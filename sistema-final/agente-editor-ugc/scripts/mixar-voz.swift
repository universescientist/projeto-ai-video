// Adiciona locução mantendo áudio ambiente em todo o vídeo (duração variável).
// Uso: swift mixar-voz.swift video.mp4 voz.mp3 saida.mp4 [config.json]
import Foundation
import AVFoundation
guard CommandLine.arguments.count == 4 || CommandLine.arguments.count == 5 else {
 fatalError("Uso: mixar-voz.swift video.mp4 voz.mp3 saida.mp4 [preset.json]")
}
var o:[String:Any]=[:]
if CommandLine.arguments.count == 5 {
 let data=try Data(contentsOf:URL(fileURLWithPath:CommandLine.arguments[4]))
 o=(try JSONSerialization.jsonObject(with:data) as? [String:Any]) ?? [:]
}
func v(_ k:String,_ x:Double)->Double {(o[k] as? NSNumber)?.doubleValue ?? x}
func time(_ s:Double)->CMTime {CMTime(seconds:max(0,s),preferredTimescale:600)}
let movie=AVURLAsset(url:URL(fileURLWithPath:CommandLine.arguments[1]))
let voice=AVURLAsset(url:URL(fileURLWithPath:CommandLine.arguments[2]))
let output=URL(fileURLWithPath:CommandLine.arguments[3])
guard let video=movie.tracks(withMediaType:.video).first,
 let voiceTrack=voice.tracks(withMediaType:.audio).first else {fatalError("Vídeo ou locução inválido")}
let dur=video.timeRange.duration
let secs=CMTimeGetSeconds(dur)
guard secs>0.4 else {fatalError("Vídeo muito curto")}
let offset=min(max(0,v("voiceOffset",0.12)),max(0,secs-0.1))
let narrationDur=CMTimeMinimum(voice.duration,CMTimeSubtract(dur,time(offset)))
let ambGain=Float(max(0,min(2,v("ambientGain",0.35))))
let ambTail=Float(max(0,min(2,v("ambientTailGain",1.0))))
let voiceGain=Float(max(0,min(2,v("voiceGain",1.05))))
let comp=AVMutableComposition()
guard let vt=comp.addMutableTrack(withMediaType:.video,preferredTrackID:kCMPersistentTrackID_Invalid),
 let at=comp.addMutableTrack(withMediaType:.audio,preferredTrackID:kCMPersistentTrackID_Invalid),
 let nt=comp.addMutableTrack(withMediaType:.audio,preferredTrackID:kCMPersistentTrackID_Invalid)
else {fatalError("Composition unavailable")}
try vt.insertTimeRange(CMTimeRange(start:.zero,duration:dur),of:video,at:.zero)
vt.preferredTransform=video.preferredTransform
let original=movie.tracks(withMediaType:.audio).first
if let source=original{
 let d=CMTimeMinimum(dur,source.timeRange.duration)
 try at.insertTimeRange(CMTimeRange(start:.zero,duration:d),of:source,at:.zero)
}
try nt.insertTimeRange(CMTimeRange(start:.zero,duration:narrationDur),of:voiceTrack,at:time(offset))
let voiceEnd=offset+CMTimeGetSeconds(narrationDur)
var tracks:[AVMutableAudioMixInputParameters]=[]
if original != nil{
 let pa=AVMutableAudioMixInputParameters(track:at)
 pa.setVolume(ambGain,at:.zero)
 if voiceEnd+0.18<secs{
  let fadeStart=max(0,voiceEnd-0.08)
  pa.setVolumeRamp(fromStartVolume:ambGain,toEndVolume:ambTail,
    timeRange:CMTimeRange(start:time(fadeStart),duration:time(min(0.55,secs-fadeStart-0.02))))
 } else {pa.setVolume(ambGain,at:.zero)}
 tracks.append(pa)
}
let pn=AVMutableAudioMixInputParameters(track:nt)
pn.setVolume(0,at:time(offset))
let fadeIn=min(0.11,CMTimeGetSeconds(narrationDur)/4)
pn.setVolumeRamp(fromStartVolume:0,toEndVolume:voiceGain,timeRange:CMTimeRange(start:time(offset),duration:time(fadeIn)))
let fadeEnd=max(offset,voiceEnd-min(0.18,CMTimeGetSeconds(narrationDur)/4))
pn.setVolumeRamp(fromStartVolume:voiceGain,toEndVolume:0,timeRange:CMTimeRange(start:time(fadeEnd),duration:time(max(0.01,voiceEnd-fadeEnd))))
tracks.append(pn)
let mix=AVMutableAudioMix();mix.inputParameters=tracks
try? FileManager.default.removeItem(at:output)
guard let export=AVAssetExportSession(asset:comp,presetName:AVAssetExportPresetHighestQuality) else {fatalError("Export session unavailable")}
export.outputURL=output;export.outputFileType = .mp4;export.audioMix=mix;export.shouldOptimizeForNetworkUse=true
let done=DispatchSemaphore(value:0);export.exportAsynchronously{done.signal()}
guard done.wait(timeout:.now()+150) == .success && export.status == .completed else {
 fatalError("Falha na mixagem: "+(export.error?.localizedDescription ?? "timeout"))
}
print("MIX_OK",output.path,"duration",secs,"voiceDuration",CMTimeGetSeconds(narrationDur),"originalAmbience",original != nil)
