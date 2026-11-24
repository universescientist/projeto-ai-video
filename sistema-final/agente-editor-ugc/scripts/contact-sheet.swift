// Contact sheet de QA visual para vídeos de duração arbitrária.
// Uso: swift contact-sheet.swift video.mp4 saida.jpg [quadros=12] [larguraPainel=1000]
import Foundation
import AVFoundation
import AppKit
guard CommandLine.arguments.count >= 3 else {fatalError("Uso: video.mp4 saida.jpg [quadros] [largura]")}
let video=AVURLAsset(url:URL(fileURLWithPath:CommandLine.arguments[1]))
let dest=URL(fileURLWithPath:CommandLine.arguments[2])
let duration=CMTimeGetSeconds(video.duration)
let samples=CommandLine.arguments.count>3 ? max(3,min(60,Int(CommandLine.arguments[3]) ?? 12)) : 12
let targetW=CommandLine.arguments.count>4 ? max(480,min(2400,Int(CommandLine.arguments[4]) ?? 1000)) : 1000
guard duration>0.2 && video.tracks(withMediaType:.video).first != nil else {fatalError("Vídeo inválido")}
let gen=AVAssetImageGenerator(asset:video)
gen.appliesPreferredTrackTransform=true
gen.requestedTimeToleranceBefore = .zero
gen.requestedTimeToleranceAfter = .zero
let cols=min(4,samples),rows=Int(ceil(Double(samples)/Double(cols)))
let cw=targetW/cols,preview=try gen.copyCGImage(at:CMTime(seconds:min(duration-0.1,0.1),preferredTimescale:600),actualTime:nil)
let ratio=Double(preview.height)/Double(preview.width),ch=Int(Double(cw)*min(2.0,max(0.4,ratio)))+24
let canvas=NSImage(size:NSSize(width:cw*cols,height:ch*rows))
canvas.lockFocus()
NSColor.black.setFill();NSRect(x:0,y:0,width:cw*cols,height:ch*rows).fill()
for i in 0..<samples{
 let t=duration*(Double(i)+0.5)/Double(samples)
 let col=i%cols,row=i/cols,x=col*cw,y=(rows-row-1)*ch
 do{
  let cg=try gen.copyCGImage(at:CMTime(seconds:t,preferredTimescale:600),actualTime:nil)
  NSImage(cgImage:cg,size:NSSize(width:cw,height:ch-24)).draw(in:NSRect(x:x,y:y+24,width:cw,height:ch-24),from:.zero,operation:.copy,fraction:1)
  (String(format:"%.2f s",t) as NSString).draw(at:NSPoint(x:x+7,y:y+3),withAttributes:[.font:NSFont.systemFont(ofSize:17,weight:.semibold),.foregroundColor:NSColor.white])
 }catch{ print("FRAME_WARNING",t,error.localizedDescription)}
}
canvas.unlockFocus()
guard let bitmap=NSBitmapImageRep(data:canvas.tiffRepresentation!),
 let jpeg=bitmap.representation(using:.jpeg,properties:[.compressionFactor:0.78]) else {fatalError("Sem imagem")}
try jpeg.write(to:dest)
print("CONTACT_SHEET_OK",dest.path,"frames",samples,"duration",duration,"bytes",jpeg.count)
