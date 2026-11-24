// Burn-in de legendas SF Pro sincronizadas com a fala, sem box/pill e sem barra de progresso.
// Uso: swift tools/legendar-ugc.swift original.mp4 legendas.json novo.mp4
import Foundation
import AVFoundation
import AppKit
import CoreImage
import CoreGraphics
import CoreText

guard CommandLine.arguments.count == 4 else {fatalError("Uso: original.mp4 captions.json output.mp4")}
let videoURL=URL(fileURLWithPath:CommandLine.arguments[1])
let jsonURL=URL(fileURLWithPath:CommandLine.arguments[2])
let outURL=URL(fileURLWithPath:CommandLine.arguments[3])
struct Cue: Decodable {let start:Double;let end:Double;let text:String;let scene:Int?}
struct Cues: Decodable {let cues:[Cue];let duration:Double?}
let cues=try JSONDecoder().decode(Cues.self,from:Data(contentsOf:jsonURL)).cues
guard cues.count>=1 && cues.count<=1000 else {fatalError("Número de legendas inválido")}
let asset=AVURLAsset(url:videoURL)
guard let track=asset.tracks(withMediaType:.video).first,
 let audio=asset.tracks(withMediaType:.audio).first else {fatalError("Falta video ou audio")}
let dur=CMTimeGetSeconds(asset.duration)
let native=track.naturalSize
guard dur>0.3 && dur<3600 else {fatalError("Duração inesperada \(dur)")}
let oriented=CGRect(origin:.zero,size:track.naturalSize).applying(track.preferredTransform)
let frameW=abs(oriented.width), frameH=abs(oriented.height)
let captionScale=frameW/360.0
let logicalHeight:CGFloat=96
let logicalWidth:CGFloat=360
let pxScale:CGFloat=2

func rgba(_ r:CGFloat,_ g:CGFloat,_ b:CGFloat,_ a:CGFloat)->CGColor {
 CGColor(colorSpace:CGColorSpaceCreateDeviceRGB(),components:[r,g,b,a])!
}
let textColor=rgba(1,1,1,1)
let outlineColor=rgba(0.035,0.05,0.075,0.96)
let fontName=NSFont.systemFont(ofSize:24,weight:.semibold).fontName
print("SYSTEM_FONT",fontName)

func renderCaption(_ text:String)->CIImage {
 let width=Int(logicalWidth*pxScale),height=Int(logicalHeight*pxScale)
 guard let ctx=CGContext(data:nil,width:width,height:height,bitsPerComponent:8,bytesPerRow:0,
  space:CGColorSpaceCreateDeviceRGB(),bitmapInfo:CGImageAlphaInfo.premultipliedLast.rawValue)
 else {fatalError("Contexto bitmap")}
 ctx.clear(CGRect(x:0,y:0,width:width,height:height))
 ctx.scaleBy(x:pxScale,y:pxScale)
 var pt:CGFloat=24
 func makeLine(_ size:CGFloat,_ color:CGColor)->CTLine {
  let ctFont=CTFontCreateWithName(fontName as CFString,size,nil)
  let str=NSAttributedString(string:text,attributes:[
   NSAttributedString.Key(rawValue:kCTFontAttributeName as String):ctFont,
   NSAttributedString.Key(rawValue:kCTForegroundColorAttributeName as String):color
  ])
  return CTLineCreateWithAttributedString(str)
 }
 var fg=makeLine(pt,textColor)
 var w=CGFloat(CTLineGetTypographicBounds(fg,nil,nil,nil))
 while w>logicalWidth-35 && pt>17 {
  pt -= 0.75
  fg=makeLine(pt,textColor)
  w=CGFloat(CTLineGetTypographicBounds(fg,nil,nil,nil))
 }
 guard w<=logicalWidth-26 else {fatalError("Legenda extensa: \(text)")}
 let border=makeLine(pt,outlineColor)
 let x=(logicalWidth-w)/2
 let baseline:CGFloat=34
 ctx.saveGState()
 for dx in stride(from:-2.0,through:2.0,by:1.0) {
  for dy in stride(from:-2.0,through:2.0,by:1.0) {
   if dx*dx+dy*dy<1 || dx*dx+dy*dy>5.5 {continue}
   ctx.textPosition=CGPoint(x:x+dx,y:baseline+dy)
   CTLineDraw(border,ctx)
  }
 }
 ctx.setShadow(offset:CGSize(width:0,height:-2),blur:3,color:outlineColor)
 ctx.textPosition=CGPoint(x:x,y:baseline)
 CTLineDraw(fg,ctx)
 ctx.restoreGState()
 guard let img=ctx.makeImage() else {fatalError("Caption bitmap")}
 return CIImage(cgImage:img).transformed(by:CGAffineTransform(scaleX:1/pxScale,y:1/pxScale))
}
let overlays=cues.map{renderCaption($0.text)}
let composition=AVMutableVideoComposition(asset:asset,applyingCIFiltersWithHandler:{request in
 let t=CMTimeGetSeconds(request.compositionTime)
 if let i=cues.firstIndex(where:{t >= $0.start && t < $0.end}) {
  let cue=cues[i]
  let image=overlays[i]
  let fadeIn=min(1,max(0,(t-cue.start)/0.08))
  let fadeOut=min(1,max(0,(cue.end-t)/0.07))
  let alpha=CGFloat(min(fadeIn,fadeOut))
  let rect=request.sourceImage.extent
  // Faixa inferior segura, fora da maior parte do rosto e longe do topo do telefone.
  let scaled=image.transformed(by:CGAffineTransform(scaleX:captionScale,y:captionScale))
  let toX=rect.minX+(rect.width-scaled.extent.width)/2
  let toY=rect.minY+40*captionScale
  let shifted=scaled.transformed(by:CGAffineTransform(translationX:toX,y:toY))
  let opacity=shifted.applyingFilter("CIColorMatrix",parameters:[
   "inputAVector":CIVector(x:0,y:0,z:0,w:alpha)])
  request.finish(with:opacity.composited(over:request.sourceImage),context:nil)
 }else{
  request.finish(with:request.sourceImage,context:nil)
 }
})
composition.renderSize=CGSize(width:frameW,height:frameH)
composition.frameDuration=CMTime(value:1,timescale:30)
try? FileManager.default.removeItem(at:outURL)
guard let export=AVAssetExportSession(asset:asset,presetName:AVAssetExportPresetHighestQuality)
 else {fatalError("Falha na sessão de exportação")}
export.outputURL=outURL
export.outputFileType = .mp4
export.videoComposition=composition
export.shouldOptimizeForNetworkUse=true
let done=DispatchSemaphore(value:0)
export.exportAsynchronously{done.signal()}
guard done.wait(timeout: .now()+180) == .success && export.status == .completed else {
 fatalError("Export falhou: "+(export.error?.localizedDescription ?? "timeout"))
}
let file=try FileManager.default.attributesOfItem(atPath:outURL.path)
print("BURNED_SUBTITLES_OK",outURL.lastPathComponent,"cues",cues.count,"duration",dur,"bytes",file[.size] ?? 0)
