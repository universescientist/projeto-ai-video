// Zoom de destaque com CORTE SECO (sem tween) em qualquer momento/foco do vídeo.
// Uso: swift zoom-corte.swift video.mp4 config.json saida.mp4
import Foundation
import AVFoundation
guard CommandLine.arguments.count == 4 else {fatalError("Uso: zoom-corte.swift entrada.mp4 config.json saida.mp4")}
let src=URL(fileURLWithPath:CommandLine.arguments[1]),dest=URL(fileURLWithPath:CommandLine.arguments[3])
guard let o=try JSONSerialization.jsonObject(with:Data(contentsOf:URL(fileURLWithPath:CommandLine.arguments[2]))) as? [String:Any] else {fatalError("Preset JSON inválido")}
func v(_ k:String,_ defaultVal:Double)->Double {(o[k] as? NSNumber)?.doubleValue ?? defaultVal}
let start=v("start",1.5),end=v("end",3.6),zoom=v("scale",1.8)
let focusX=max(0,min(1,v("focusX",0.5))),focusY=max(0,min(1,v("focusY",0.5)))
let asset=AVURLAsset(url:src)
guard let track=asset.tracks(withMediaType:.video).first else {fatalError("Vídeo sem faixa")}
let dur=CMTimeGetSeconds(track.timeRange.duration)
guard dur>0.5 && start>=0 && end>start && end<=dur && zoom>=1 && zoom<=4 else {fatalError("Config de zoom inválida")}
let rect=CGRect(origin:.zero,size:track.naturalSize).applying(track.preferredTransform)
let w=abs(rect.width),h=abs(rect.height)
let vc=AVMutableVideoComposition()
vc.renderSize=CGSize(width:w,height:h);vc.frameDuration=CMTime(value:1,timescale:30)
func time(_ n:Double)->CMTime {CMTime(seconds:n,preferredTimescale:600)}
func makeInstruction(_ a:Double,_ b:Double,_ scale:Double)->AVMutableVideoCompositionInstruction {
 let ins=AVMutableVideoCompositionInstruction()
 ins.timeRange=CMTimeRange(start:time(a),duration:time(b-a))
 let layer=AVMutableVideoCompositionLayerInstruction(assetTrack:track)
 let trans=track.preferredTransform
  .concatenating(CGAffineTransform(translationX:-rect.minX,y:-rect.minY))
  .concatenating(CGAffineTransform(scaleX:scale,y:scale))
  .concatenating(CGAffineTransform(translationX:w*(1-scale)*focusX,y:h*(1-scale)*focusY))
 layer.setTransform(trans,at:time(a));ins.layerInstructions=[layer]
 return ins
}
var instructions:[AVMutableVideoCompositionInstruction]=[]
if start>0 {instructions.append(makeInstruction(0,start,1))}
instructions.append(makeInstruction(start,end,zoom))
if end<dur {instructions.append(makeInstruction(end,dur,1))}
vc.instructions=instructions
try? FileManager.default.removeItem(at:dest)
guard let exporter=AVAssetExportSession(asset:asset,presetName:AVAssetExportPresetHighestQuality) else {fatalError("Exporter")}
exporter.outputURL=dest;exporter.outputFileType = .mp4;exporter.videoComposition=vc;exporter.shouldOptimizeForNetworkUse=true
let sem=DispatchSemaphore(value:0);exporter.exportAsynchronously{sem.signal()}
guard sem.wait(timeout:.now()+150) == .success && exporter.status == .completed else {fatalError("Falha export: "+(exporter.error?.localizedDescription ?? "timeout"))}
print("ZOOM_CORTE_OK",dest.path,"interval",start,end,"scale",zoom,"focus",focusX,focusY)
