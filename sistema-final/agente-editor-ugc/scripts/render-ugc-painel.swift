// Etapa 3 UGC, renderização 100% local: captura real dentro de mockup de smartphone.
// Uso: swift tools/render-ugc-painel.swift screenshot.png saida.mp4
import Foundation
import AppKit
import AVFoundation
import CoreGraphics
import CoreVideo

guard CommandLine.arguments.count == 3 || CommandLine.arguments.count == 4 else { fatalError("Uso: render-ugc-painel screenshot.png saida.mp4 [preset.json]") }
var preset:[String:Any]=[:]
if CommandLine.arguments.count == 4 {
 let data=try Data(contentsOf:URL(fileURLWithPath:CommandLine.arguments[3]))
 guard let parsed=try JSONSerialization.jsonObject(with:data) as? [String:Any] else {fatalError("Preset inválido")}
 preset=parsed
}
func opt(_ key:String,_ defaultValue:Double)->Double { (preset[key] as? NSNumber)?.doubleValue ?? defaultValue }
func optBool(_ key:String,_ defaultValue:Bool)->Bool { (preset[key] as? Bool) ?? defaultValue }
let W=Int(opt("width",720)),H=Int(opt("height",1280)),fps=Int(opt("fps",30))
let seconds=opt("duration",8.55)
guard W >= 180 && W<=2160 && H>=320 && H<=3840 && W%2==0 && H%2==0 &&
 fps>=12 && fps<=60 && seconds>=0.5 && seconds<=120 else {fatalError("Parâmetros inválidos no preset")}
let frames=max(1,Int((seconds*Double(fps)).rounded()))
let entranceSeconds=max(0.1,opt("entranceSeconds",1.13))
let floatAmplitude=CGFloat(max(0,min(25,opt("floatAmplitude",4))))
let motionScaleDelta=CGFloat(max(-0.15,min(0.4,opt("motionScaleDelta",0.024))))
let tiltStart=CGFloat(max(-0.6,min(0.6,opt("tiltStart",-0.14))))
let highlightEnabled=optBool("highlightRegions",false)
func parseHex(_ val:Any?)->UInt32? {
 guard let str=val as? String else {return nil}
 let v=str.trimmingCharacters(in:CharacterSet(charactersIn:"#"))
 return UInt32(v,radix:16)
}
let backgroundColor=parseHex(preset["background"]) ?? 0x0c1122
let tint1=parseHex(preset["tint1"]) ?? 0x33bfb9
let tint2=parseHex(preset["tint2"]) ?? 0x9875ff

let imageURL = URL(fileURLWithPath:CommandLine.arguments[1])
let fileURL = URL(fileURLWithPath:CommandLine.arguments[2])
guard let image = NSImage(contentsOf:imageURL),
      let cgImage = image.cgImage(forProposedRect:nil,context:nil,hints:nil) else { fatalError("Não foi possível ler a captura") }

let screen = CGRect(x:-205,y:-366,width:410,height:732)
let highlightAreas:[CGRect]=(preset["highlightAreas"] as? [[String:Any]] ?? []).compactMap { region in
 guard let xn=region["x"] as? NSNumber,let yn=region["y"] as? NSNumber,
 let wn=region["width"] as? NSNumber,let hn=region["height"] as? NSNumber else{return nil}
 let x=xn.doubleValue,y=yn.doubleValue,w=wn.doubleValue,h=hn.doubleValue
 guard x>=0 && y>=0 && w>0 && h>0 && x+w<=1.001 && y+h<=1.001 else {return nil}
 return CGRect(x:screen.minX+CGFloat(x)*screen.width,
 y:screen.minY+CGFloat(1-y-h)*screen.height,
 width:CGFloat(w)*screen.width,height:CGFloat(h)*screen.height)
}
// Sem tipografia externa à captura de tela. Destaques opcionais são regiões normalizadas fornecidas pelo briefing.

func color(_ rgb: UInt32,_ a:CGFloat=1)->CGColor {
 CGColor(colorSpace:CGColorSpaceCreateDeviceRGB(), components:[
  CGFloat((rgb>>16)&255)/255,CGFloat((rgb>>8)&255)/255,CGFloat(rgb&255)/255,a
 ])!
}
func rounded(_ r:CGRect,_ radius:CGFloat)->CGPath {
 CGPath(roundedRect:r,cornerWidth:radius,cornerHeight:radius,transform:nil)
}
func fill(_ ctx:CGContext,_ r:CGRect,_ radius:CGFloat,_ c:CGColor) {
 ctx.addPath(rounded(r,radius));ctx.setFillColor(c);ctx.fillPath()
}
func stroke(_ ctx:CGContext,_ r:CGRect,_ radius:CGFloat,_ c:CGColor,_ width:CGFloat=1) {
 ctx.addPath(rounded(r,radius));ctx.setStrokeColor(c);ctx.setLineWidth(width);ctx.strokePath()
}
func linear(_ ctx:CGContext,_ colors:[CGColor],_ points:[CGFloat],from:CGPoint,to:CGPoint) {
 let gradient=CGGradient(colorsSpace:CGColorSpaceCreateDeviceRGB(),colors:colors as CFArray,locations:points)!
 ctx.drawLinearGradient(gradient,start:from,end:to,options:[.drawsBeforeStartLocation,.drawsAfterEndLocation])
}
func glow(_ ctx:CGContext,_ center:CGPoint,_ radius:CGFloat,_ tint:UInt32,_ alpha:CGFloat) {
 let grad=CGGradient(colorsSpace:CGColorSpaceCreateDeviceRGB(),
   colors:[color(tint,alpha),color(tint,0)] as CFArray,locations:[0,1])!
 ctx.drawRadialGradient(grad,startCenter:center,startRadius:0,endCenter:center,endRadius:radius,options:[])
}
func smooth(_ x:Double)->CGFloat {
 let t=CGFloat(max(0,min(1,x)));return t*t*(3-2*t)
}
func outBack(_ x:Double)->CGFloat {
 let t=CGFloat(max(0,min(1,x)))-1
 return 1 + 2.70158*t*t*t + 1.70158*t*t
}

func render(_ ctx:CGContext,time t:Double) {
 let w:CGFloat=720,h:CGFloat=1280
 ctx.saveGState()
 ctx.scaleBy(x:CGFloat(W)/w,y:CGFloat(H)/h)
 ctx.setFillColor(color(backgroundColor))
 ctx.fill(CGRect(x:0,y:0,width:w,height:h))
 linear(ctx,[color(0x0e1729),color(0x17172d),color(0x0a1020)],[0,0.55,1],
   from:CGPoint(x:0,y:h),to:CGPoint(x:w,y:0))
 glow(ctx,CGPoint(x:125,y:885),430,tint1,0.24)
 glow(ctx,CGPoint(x:635,y:410),490,tint2,0.22)
 glow(ctx,CGPoint(x:615,y:1115),290,0xffbb69,0.13)
 for row in 0..<12 {
  for col in 0..<7 {
   let x=CGFloat(col)*111+34,y=CGFloat(row)*112+31
   ctx.setFillColor(color(0xffffff,0.018))
   ctx.fillEllipse(in:CGRect(x:x,y:y,width:2.8,height:2.8))
  }
 }
 // Sem textos, legendas, selos ou barras adicionados.
 // Somente o smartphone, a captura original do aplicativo e os movimentos de câmera.
 // Luz, sombra, entrada tipo produto premium saindo de baixo.
 let entrance=outBack(t/entranceSeconds)
 let bottom:CGFloat = -540
 let centerY=bottom+(610-bottom)*entrance+CGFloat(sin(max(0,t-1.0)*1.25))*floatAmplitude
 let tilt:CGFloat=tiltStart*(1-smooth(t/1.1))+0.014*CGFloat(sin(max(0,t-1.2)*0.9))
 let motionScale:CGFloat=0.84+0.16*smooth(t/1.05)+motionScaleDelta*smooth((t-2.6)/1.5)
 let dx=CGFloat(sin(t*0.6))*5
 ctx.saveGState()
 ctx.translateBy(x:w/2+dx,y:centerY)
 ctx.rotate(by:tilt)
 ctx.scaleBy(x:motionScale,y:motionScale)
 // Sombra em profundidade
 ctx.saveGState()
 ctx.setShadow(offset:CGSize(width:29,height:-31),blur:54,color:color(0x000000,0.72))
 fill(ctx,CGRect(x:-229,y:-397,width:458,height:794),61,color(0x0b0c14))
 ctx.restoreGState()
 // Coluna prateada com lateral escura e moldura metálica.
 let frame=CGRect(x:-231,y:-402,width:462,height:804)
 ctx.saveGState()
 ctx.addPath(rounded(frame,61));ctx.clip()
 linear(ctx,[color(0xa1adb5),color(0x252a35),color(0x66717c),color(0x1b2230)],[0,0.26,0.61,1],
   from:CGPoint(x:frame.minX,y:0),to:CGPoint(x:frame.maxX,y:0))
 ctx.restoreGState()
 stroke(ctx,CGRect(x:-228,y:-399,width:456,height:798),60,color(0xe5f4fc,0.43),2)
 fill(ctx,CGRect(x:-224,y:-394,width:448,height:788),57,color(0x080c13))
 stroke(ctx,CGRect(x:-222,y:-392,width:444,height:784),55,color(0x8794a3,0.33),1.2)
 // Botões físicos e micro sombras.
 fill(ctx,CGRect(x:-237,y:140,width:7,height:72),3,color(0x657181))
 fill(ctx,CGRect(x:-237,y:31,width:7,height:86),3,color(0x657181))
 fill(ctx,CGRect(x:230,y:53,width:7,height:100),3,color(0x778490))
 stroke(ctx,CGRect(x:-237,y:140,width:7,height:72),3,color(0xe8effb,0.3))
 // Vidro real com captura exata. A máscara mantém cantos naturais.
 ctx.saveGState()
 ctx.addPath(rounded(screen,44))
 ctx.clip()
 ctx.draw(cgImage,in:screen)
 // Reflexo superior bem sutil, sem esconder gráficos.
 let reflection=CGGradient(colorsSpace:CGColorSpaceCreateDeviceRGB(),
 colors:[color(0xffffff,0.13),color(0xffffff,0)] as CFArray,locations:[0,1])!
 ctx.drawLinearGradient(reflection,start:CGPoint(x:-150,y:screen.maxY),
   end:CGPoint(x:95,y:screen.minY),options:[])
 // Realce animado sobre funcionalidades da imagem (sem mudar dados ou inventar interface).
 if highlightEnabled && !highlightAreas.isEmpty && t>2.1 && t<seconds-0.3 {
  let regionDuration=max(0.25,(seconds-2.4)/Double(highlightAreas.count))
  let stage=max(0,min(highlightAreas.count-1,Int((t-2.1)/regionDuration)))
  let area=highlightAreas[stage]
  let fade=smooth((t-(2.1+Double(stage)*regionDuration))/0.22)
  stroke(ctx,area,18,color(0x42f6de,0.48*fade),3.3)
  ctx.setShadow(offset:.zero,blur:18,color:color(0x3ff4e0,0.25*fade))
  stroke(ctx,area,18,color(0x52f7de,0.20*fade),2)
  ctx.setShadow(offset:.zero,blur:0,color:nil)
 }
 ctx.restoreGState()
 stroke(ctx,screen,44,color(0x9caeb8,0.55),1.9)
 // Dynamic Island: dois sensores e lente, dentro do corpo.
 fill(ctx,CGRect(x:-66,y:332,width:132,height:29),15,color(0x020408,0.97))
 fill(ctx,CGRect(x:37,y:340,width:11,height:11),6,color(0x101e32))
 fill(ctx,CGRect(x:40,y:344,width:3,height:3),2,color(0x3c5e79,0.85))
 // Reflexo sobre laterais, reforça materialidade do mockup.
 fill(ctx,CGRect(x:-224,y:-300,width:3,height:570),1.5,color(0xffffff,0.16))
 fill(ctx,CGRect(x:220,y:-200,width:2,height:490),1,color(0xffffff,0.12))
 ctx.restoreGState()
 // Nenhuma sobreposição gráfica externa ao aplicativo.
 ctx.restoreGState()
}

let attr:[String:Any]=[
 kCVPixelBufferPixelFormatTypeKey as String:kCVPixelFormatType_32ARGB,
 kCVPixelBufferWidthKey as String:W,
 kCVPixelBufferHeightKey as String:H,
 kCVPixelBufferCGImageCompatibilityKey as String:true,
 kCVPixelBufferCGBitmapContextCompatibilityKey as String:true
]
if FileManager.default.fileExists(atPath:fileURL.path){try FileManager.default.removeItem(at:fileURL)}
let writer=try AVAssetWriter(outputURL:fileURL,fileType:.mp4)
let input=AVAssetWriterInput(mediaType:.video,outputSettings:[
 AVVideoCodecKey:AVVideoCodecType.h264,AVVideoWidthKey:W,AVVideoHeightKey:H,
 AVVideoCompressionPropertiesKey:[AVVideoAverageBitRateKey:4_800_000,AVVideoExpectedSourceFrameRateKey:fps,AVVideoMaxKeyFrameIntervalKey:fps*2]
])
input.expectsMediaDataInRealTime=false
let adapter=AVAssetWriterInputPixelBufferAdaptor(assetWriterInput:input,sourcePixelBufferAttributes:attr)
guard writer.canAdd(input) else {fatalError("Não aceita vídeo")}
writer.add(input)
guard writer.startWriting() else {fatalError("Falha ao iniciar encoder: "+(writer.error?.localizedDescription ?? ""))}
writer.startSession(atSourceTime:.zero)

for index in 0..<frames {
 while !input.isReadyForMoreMediaData {Thread.sleep(forTimeInterval:0.003)}
 var opt:CVPixelBuffer?
 let st=CVPixelBufferPoolCreatePixelBuffer(kCFAllocatorDefault,adapter.pixelBufferPool!,&opt)
 guard st==kCVReturnSuccess,let buffer=opt else {fatalError("Falha pixel buffer \(st)")}
 CVPixelBufferLockBaseAddress(buffer,[])
 let base=CVPixelBufferGetBaseAddress(buffer)!
 guard let ctx=CGContext(data:base,width:W,height:H,bitsPerComponent:8,
   bytesPerRow:CVPixelBufferGetBytesPerRow(buffer),space:CGColorSpaceCreateDeviceRGB(),
   bitmapInfo:CGImageAlphaInfo.noneSkipFirst.rawValue) else {fatalError("Contexto inválido")}
 ctx.interpolationQuality = .high
 render(ctx,time:Double(index)/Double(fps))
 ctx.flush()
 let timestamp=CMTime(value:CMTimeValue(index),timescale:CMTimeScale(fps))
 guard adapter.append(buffer,withPresentationTime:timestamp) else {
  fatalError("Falha no frame \(index): "+(writer.error?.localizedDescription ?? "unknown"))
 }
 CVPixelBufferUnlockBaseAddress(buffer,[])
 if index%60==0 {print("RENDER",index,"/",frames)}
}
input.markAsFinished()
let done=DispatchSemaphore(value:0)
writer.finishWriting{done.signal()}
guard done.wait(timeout: .now() + 120) == .success && writer.status == .completed else {
 fatalError("Falha na gravação: "+(writer.error?.localizedDescription ?? "timeout"))
}
let size=(try FileManager.default.attributesOfItem(atPath:fileURL.path))[.size] ?? -1
print("VIDEO_OK",fileURL.path,"frames",frames,"fps",fps,"dimensions",W,H,"bytes",size)
