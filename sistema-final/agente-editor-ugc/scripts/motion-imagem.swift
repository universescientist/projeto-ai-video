// Motion universal de imagem (produto, interface, cartaz, logo), sem texto inventado.
// Uso: swift motion-imagem.swift foto.png config.json saida.mp4
import Foundation
import AppKit
import AVFoundation
import CoreGraphics
import CoreVideo
guard CommandLine.arguments.count==4 else {fatalError("Uso: motion-imagem.swift imagem.png preset.json saida.mp4")}
let input=URL(fileURLWithPath:CommandLine.arguments[1]),config=URL(fileURLWithPath:CommandLine.arguments[2]),output=URL(fileURLWithPath:CommandLine.arguments[3])
guard let picture=NSImage(contentsOf:input),let cg=picture.cgImage(forProposedRect:nil,context:nil,hints:nil) else {fatalError("Imagem inválida")}
guard let o=try JSONSerialization.jsonObject(with:Data(contentsOf:config)) as? [String:Any] else {fatalError("Preset inválido")}
func num(_ n:String,_ d:Double)->Double {(o[n] as? NSNumber)?.doubleValue ?? d}
func str(_ n:String,_ d:String)->String {(o[n] as? String) ?? d}
func hex(_ n:String,_ d:UInt32)->UInt32 {UInt32(str(n,String(format:"%06X",d)).replacingOccurrences(of:"#",with:""),radix:16) ?? d}
func c(_ n:UInt32,_ a:CGFloat=1)->CGColor {CGColor(colorSpace:CGColorSpaceCreateDeviceRGB(),components:[CGFloat((n>>16)&255)/255,CGFloat((n>>8)&255)/255,CGFloat(n&255)/255,a])!}
func smooth(_ v:Double)->CGFloat {let t=CGFloat(max(0,min(1,v)));return t*t*(3-2*t)}
let W=Int(num("width",720)),H=Int(num("height",1280)),fps=Int(num("fps",30)),duration=num("duration",5)
guard W>=180&&W<=2160&&H>=320&&H<=3840&&W%2==0&&H%2==0&&fps>=12&&fps<=60&&duration>=0.4&&duration<=120 else {fatalError("Configuração inválida")}
let frames=Int((duration*Double(fps)).rounded()),entry=str("entry","slide-up"),bg=hex("background",0x0b1121),accent=hex("accent",0x37aeb7)
let baseScale=CGFloat(max(0.2,min(1.0,num("imageSize",0.77)))),floating=CGFloat(max(0,min(30,num("floatAmplitude",8))))
let angle=CGFloat(num("tiltDegrees",-2)*Double.pi/180),zoomEnd=CGFloat(max(0.7,min(1.4,num("zoomEnd",1.04))))
let entryDuration=max(0.1,min(duration,num("entryDuration",0.85)))
let attr:[String:Any]=[
 kCVPixelBufferPixelFormatTypeKey as String:kCVPixelFormatType_32ARGB,
 kCVPixelBufferWidthKey as String:W,kCVPixelBufferHeightKey as String:H,
 kCVPixelBufferCGImageCompatibilityKey as String:true,kCVPixelBufferCGBitmapContextCompatibilityKey as String:true
]
try? FileManager.default.removeItem(at:output)
let writer=try AVAssetWriter(outputURL:output,fileType:.mp4)
let media=AVAssetWriterInput(mediaType:.video,outputSettings:[
 AVVideoCodecKey:AVVideoCodecType.h264,AVVideoWidthKey:W,AVVideoHeightKey:H,
 AVVideoCompressionPropertiesKey:[AVVideoAverageBitRateKey:3_500_000,AVVideoExpectedSourceFrameRateKey:fps]
])
media.expectsMediaDataInRealTime=false
let adaptor=AVAssetWriterInputPixelBufferAdaptor(assetWriterInput:media,sourcePixelBufferAttributes:attr)
guard writer.canAdd(media) else {fatalError("Codec unavailable")}
writer.add(media)
guard writer.startWriting() else {fatalError("Writer: "+(writer.error?.localizedDescription ?? "unknown"))}
writer.startSession(atSourceTime:.zero)
let w=CGFloat(W),h=CGFloat(H)
let maxW=w*baseScale,maxH=h*baseScale
let ratio=CGFloat(cg.width)/CGFloat(cg.height)
var imW=min(maxW,maxH*ratio),imH=imW/ratio
if imH>maxH {imH=maxH;imW=imH*ratio}
for n in 0..<frames{
 while !media.isReadyForMoreMediaData {Thread.sleep(forTimeInterval:0.002)}
 var pb:CVPixelBuffer?
 guard CVPixelBufferPoolCreatePixelBuffer(kCFAllocatorDefault,adaptor.pixelBufferPool!,&pb)==kCVReturnSuccess,let buffer=pb else {fatalError("No pixel buffer")}
 CVPixelBufferLockBaseAddress(buffer,[])
 guard let ctx=CGContext(data:CVPixelBufferGetBaseAddress(buffer),width:W,height:H,bitsPerComponent:8,bytesPerRow:CVPixelBufferGetBytesPerRow(buffer),space:CGColorSpaceCreateDeviceRGB(),bitmapInfo:CGImageAlphaInfo.noneSkipFirst.rawValue) else {fatalError("Context")}
 ctx.interpolationQuality = .high
 ctx.setFillColor(c(bg));ctx.fill(CGRect(x:0,y:0,width:w,height:h))
 let grad=CGGradient(colorsSpace:CGColorSpaceCreateDeviceRGB(),colors:[c(accent,0.30),c(accent,0)] as CFArray,locations:[0,1])!
 ctx.drawRadialGradient(grad,startCenter:CGPoint(x:w*0.25,y:h*0.7),startRadius:0,endCenter:CGPoint(x:w*0.25,y:h*0.7),endRadius:max(w,h)*0.9,options:[])
 let t=Double(n)/Double(fps),p=smooth(t/entryDuration)
 let objectY=h/2+(entry=="slide-up" ? (-h*0.87)*(1-p) : 0)+floating*CGFloat(sin(t*1.7))
 let scale=(entry=="scale" ? 0.75+0.25*p : 1)*CGFloat(1+(Double(zoomEnd)-1)*Double(smooth(t/duration)))
 let alpha=entry=="fade" ? p : 1
 ctx.saveGState()
 ctx.translateBy(x:w/2,y:objectY)
 ctx.rotate(by:angle*(1-p*0.7))
 ctx.scaleBy(x:scale,y:scale)
 ctx.setAlpha(alpha)
 ctx.setShadow(offset:CGSize(width:18,height:-30),blur:35,color:c(0x000000,0.48))
 let rect=CGRect(x:-imW/2,y:-imH/2,width:imW,height:imH)
 let radius=min(35,min(imW,imH)*0.06)
 ctx.addPath(CGPath(roundedRect:rect,cornerWidth:radius,cornerHeight:radius,transform:nil))
 ctx.clip()
 ctx.draw(cg,in:rect)
 ctx.restoreGState()
 ctx.flush()
 let pts=CMTime(value:CMTimeValue(n),timescale:CMTimeScale(fps))
 guard adaptor.append(buffer,withPresentationTime:pts) else {fatalError("Encoding failed frame "+String(n))}
 CVPixelBufferUnlockBaseAddress(buffer,[])
}
media.markAsFinished()
let done=DispatchSemaphore(value:0);writer.finishWriting{done.signal()}
guard done.wait(timeout:.now()+150) == .success && writer.status == .completed else {fatalError("Writer failed: "+(writer.error?.localizedDescription ?? "timeout"))}
print("MOTION_IMAGEM_OK",output.path,"frames",frames,"seconds",duration,"entry",entry)
