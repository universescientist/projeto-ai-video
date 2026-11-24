// Overlay de notificação demonstrativa no PLANO-SEQUÊNCIA, sem cortes nem nova geração.
// swift tools/ugc-notificacao-overlay.swift video-entrada.mp4 video-saida.mp4
import Foundation
import AppKit
import AVFoundation
import CoreImage
import CoreText

guard CommandLine.arguments.count == 3 else { fatalError("Uso: video.mp4 saida.mp4") }
let input = URL(fileURLWithPath: CommandLine.arguments[1])
let output = URL(fileURLWithPath: CommandLine.arguments[2])
let asset=AVURLAsset(url:input)
guard let track=asset.tracks(withMediaType:.video).first else {fatalError("Vídeo sem faixa")}
let duration=CMTimeGetSeconds(asset.duration)
guard duration>9.6 && duration<10.4 else {fatalError("Duração inesperada")}
let cardW=328, cardH=115
let ctx=CGContext(data:nil,width:cardW,height:cardH,bitsPerComponent:8,bytesPerRow:0,
    space:CGColorSpaceCreateDeviceRGB(),bitmapInfo:CGImageAlphaInfo.premultipliedLast.rawValue)!
func rgba(_ rgb:UInt32,_ a:CGFloat=1)->CGColor {
 CGColor(colorSpace:CGColorSpaceCreateDeviceRGB(),components:[CGFloat((rgb>>16)&255)/255,CGFloat((rgb>>8)&255)/255,CGFloat(rgb&255)/255,a])!
}
func fill(_ rect:CGRect,_ radius:CGFloat,_ color:CGColor){
 ctx.addPath(CGPath(roundedRect:rect,cornerWidth:radius,cornerHeight:radius,transform:nil))
 ctx.setFillColor(color);ctx.fillPath()
}
func text(_ string:String,x:CGFloat,y:CGFloat,fontSize:CGFloat,weight:NSFont.Weight,color:CGColor) {
 let f=NSFont.systemFont(ofSize:fontSize,weight:weight)
 let font=CTFontCreateWithName(f.fontName as CFString,fontSize,nil)
 let str=NSAttributedString(string:string,attributes:[
  NSAttributedString.Key(rawValue:kCTFontAttributeName as String):font,
  NSAttributedString.Key(rawValue:kCTForegroundColorAttributeName as String):color
 ])
 ctx.textPosition=CGPoint(x:x,y:y)
 CTLineDraw(CTLineCreateWithAttributedString(str),ctx)
}
ctx.clear(CGRect(x:0,y:0,width:cardW,height:cardH))
ctx.saveGState()
ctx.setShadow(offset:CGSize(width:0,height:-3),blur:10,color:rgba(0x000000,0.25))
fill(CGRect(x:5,y:10,width:318,height:98),19,rgba(0xf9fcff,0.97))
ctx.restoreGState()
fill(CGRect(x:19,y:51,width:44,height:44),12,rgba(0x17bba9))
text("GF",x:29,y:64,fontSize:15,weight:.bold,color:rgba(0xffffff))
text("Gestão Financeira",x:74,y:84,fontSize:15,weight:.semibold,color:rgba(0x172135))
text("agora",x:272,y:84,fontSize:10,weight:.regular,color:rgba(0x788297))
text("Cartão vence em 2 dias",x:74,y:61,fontSize:13,weight:.medium,color:rgba(0x29344b))
text("R$ 1.240,00 na agenda",x:74,y:43,fontSize:11,weight:.regular,color:rgba(0x54627c))
guard let cg=ctx.makeImage() else {fatalError("Não criou overlay")}
let overlay=CIImage(cgImage:cg)
func smooth(_ v:Double)->Double {let t=max(0,min(1,v));return t*t*(3-2*t)}
let comp=AVMutableVideoComposition(asset:asset,applyingCIFiltersWithHandler:{request in
 let t=CMTimeGetSeconds(request.compositionTime)
 if t<4.4 || t>7.4 {request.finish(with:request.sourceImage,context:nil);return}
 let alpha=smooth((t-4.4)/0.25)*(1-smooth((t-7.0)/0.4))
 let eased=smooth((t-4.4)/0.28)
 let rect=request.sourceImage.extent
 let px=rect.minX+(rect.width-CGFloat(cardW))/2
 let py=rect.maxY-CGFloat(cardH)-6+CGFloat(9*(1-eased))
 let transformed=overlay.transformed(by:CGAffineTransform(translationX:px,y:py))
 let adjusted=transformed.applyingFilter("CIColorMatrix",parameters:[
  "inputAVector":CIVector(x:0,y:0,z:0,w:CGFloat(alpha))
 ])
 let composed=adjusted.composited(over:request.sourceImage)
 request.finish(with:composed,context:nil)
})
comp.frameDuration=CMTime(value:1,timescale:24)
if FileManager.default.fileExists(atPath:output.path){try FileManager.default.removeItem(at:output)}
guard let export=AVAssetExportSession(asset:asset,presetName:AVAssetExportPresetHighestQuality) else {fatalError("No exporter")}
export.outputURL=output
export.outputFileType = .mp4
export.videoComposition=comp
export.shouldOptimizeForNetworkUse=true
let sem=DispatchSemaphore(value:0)
export.exportAsynchronously{sem.signal()}
guard sem.wait(timeout:.now()+120) == .success && export.status == .completed else {
 fatalError("Export failure: "+(export.error?.localizedDescription ?? "timeout"))
}
print("NOTIFICATION_OVERLAY_SUCCESS",output.path, "duration",duration)
