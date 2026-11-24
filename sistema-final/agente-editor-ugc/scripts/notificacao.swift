// Notificação variável como overlay de motion local. Texto e timing definidos por JSON.
// Uso: swift notificacao.swift origem.mp4 config.json saida.mp4
import Foundation
import AVFoundation
import AppKit
import CoreImage
import CoreText
guard CommandLine.arguments.count == 4 else {fatalError("Uso: notificacao.swift entrada.mp4 preset.json saida.mp4")}
let src=URL(fileURLWithPath:CommandLine.arguments[1])
let cfg=URL(fileURLWithPath:CommandLine.arguments[2])
let dest=URL(fileURLWithPath:CommandLine.arguments[3])
guard let options=try JSONSerialization.jsonObject(with:Data(contentsOf:cfg)) as? [String:Any] else {fatalError("Preset inválido")}
func opt(_ k:String,_ fallback:String)->String {(options[k] as? String) ?? fallback}
func num(_ k:String,_ fallback:Double)->Double {(options[k] as? NSNumber)?.doubleValue ?? fallback}
func rgb(_ s:String)->UInt32{UInt32(s.replacingOccurrences(of:"#",with:""),radix:16) ?? 0x19bba7}
func c(_ n:UInt32,_ alpha:CGFloat=1)->CGColor {
 CGColor(colorSpace:CGColorSpaceCreateDeviceRGB(),components:[CGFloat((n>>16)&255)/255,CGFloat((n>>8)&255)/255,CGFloat(n&255)/255,alpha])!
}
let title=opt("title","Lembrete")
let message=opt("message","Você tem uma atualização")
let detail=opt("detail","Toque para conferir")
let logo=String(opt("logo","•").prefix(2))
let pos=opt("position","top")
let start=num("start",1.0),end=num("end",3.0)
let tint=rgb(opt("tint","#16b8a1"))
let asset=AVURLAsset(url:src)
guard let video=asset.tracks(withMediaType:.video).first else {fatalError("Vídeo não encontrado")}
let duration=CMTimeGetSeconds(asset.duration)
guard duration>0.1 && start>=0 && end>start && end<=duration+0.01 else {fatalError("Timing da notificação incorreto")}
let width=328,height=115
guard let ctx=CGContext(data:nil,width:width,height:height,bitsPerComponent:8,bytesPerRow:0,space:CGColorSpaceCreateDeviceRGB(),bitmapInfo:CGImageAlphaInfo.premultipliedLast.rawValue) else {fatalError("Bitmap")}
ctx.clear(CGRect(x:0,y:0,width:width,height:height))
func rounded(_ r:CGRect,_ radius:CGFloat,_ color:CGColor){
 ctx.addPath(CGPath(roundedRect:r,cornerWidth:radius,cornerHeight:radius,transform:nil))
 ctx.setFillColor(color);ctx.fillPath()
}
func line(_ str:String,_ x:CGFloat,_ y:CGFloat,_ fontSize:CGFloat,_ weight:NSFont.Weight,_ color:CGColor,_ limit:CGFloat){
 var size=fontSize
 var textline:CTLine
 repeat {
  let f=NSFont.systemFont(ofSize:size,weight:weight)
  let font=CTFontCreateWithName(f.fontName as CFString,size,nil)
  let attrs:[NSAttributedString.Key:Any]=[
   NSAttributedString.Key(rawValue:kCTFontAttributeName as String):font,
   NSAttributedString.Key(rawValue:kCTForegroundColorAttributeName as String):color
  ]
  textline=CTLineCreateWithAttributedString(NSAttributedString(string:str,attributes:attrs))
  if CGFloat(CTLineGetTypographicBounds(textline,nil,nil,nil))<=limit || size<=8 {break}
  size-=0.7
 } while true
 ctx.textPosition=CGPoint(x:x,y:y);CTLineDraw(textline,ctx)
}
ctx.saveGState()
ctx.setShadow(offset:CGSize(width:0,height:-4),blur:10,color:c(0x000000,0.22))
rounded(CGRect(x:5,y:10,width:318,height:98),19,c(0xf7fafc,0.98))
ctx.restoreGState()
rounded(CGRect(x:19,y:51,width:44,height:44),12,c(tint))
line(logo,29,65,15,.bold,c(0xffffff),29)
line(title,74,84,15,.semibold,c(0x172135),206)
line(message,74,61,13,.medium,c(0x29344b),224)
line(detail,74,43,11,.regular,c(0x54627c),225)
guard let image=ctx.makeImage() else {fatalError("Não renderizou notificação")}
let ci=CIImage(cgImage:image)
func smooth(_ x:Double)->Double{let t=max(0,min(1,x));return t*t*(3-2*t)}
let comp=AVMutableVideoComposition(asset:asset,applyingCIFiltersWithHandler:{request in
 let t=CMTimeGetSeconds(request.compositionTime)
 if t<start || t>end {request.finish(with:request.sourceImage,context:nil);return}
 let alpha=CGFloat(smooth((t-start)/0.21)*(1-smooth((t-(end-0.25))/0.25)))
 let rect=request.sourceImage.extent
 let scale=rect.width/360
 let card=ci.transformed(by:CGAffineTransform(scaleX:scale,y:scale))
 let x=rect.minX+(rect.width-card.extent.width)/2
 let drift=CGFloat((1-smooth((t-start)/0.22))*9)*scale
 let y=pos=="bottom" ? rect.minY+30*scale+drift : rect.maxY-card.extent.height-10*scale+drift
 let moved=card.transformed(by:CGAffineTransform(translationX:x,y:y))
 let opacity=moved.applyingFilter("CIColorMatrix",parameters:["inputAVector":CIVector(x:0,y:0,z:0,w:alpha)])
 request.finish(with:opacity.composited(over:request.sourceImage),context:nil)
})
let r=CGRect(origin:.zero,size:video.naturalSize).applying(video.preferredTransform)
comp.renderSize=CGSize(width:abs(r.width),height:abs(r.height))
comp.frameDuration=CMTime(value:1,timescale:30)
try? FileManager.default.removeItem(at:dest)
guard let export=AVAssetExportSession(asset:asset,presetName:AVAssetExportPresetHighestQuality) else {fatalError("Sem export")}
export.outputURL=dest;export.outputFileType = .mp4;export.videoComposition=comp;export.shouldOptimizeForNetworkUse=true
let done=DispatchSemaphore(value:0);export.exportAsynchronously{done.signal()}
guard done.wait(timeout:.now()+150) == .success && export.status == .completed else {
 fatalError("Export falhou: "+(export.error?.localizedDescription ?? "timeout"))
}
print("NOTIFICACAO_OK",dest.path,"time",start,end,"title",title)
