// Insere narração local em vídeo renderizado, com entrada curta e fade final.
// swift tools/muxar-voz-ugc.swift video.mp4 voz.aiff saida.mp4
import Foundation
import AVFoundation
guard CommandLine.arguments.count == 4 else { fatalError("Uso: video.mp4 voz.aiff saida.mp4") }
let video=AVURLAsset(url:URL(fileURLWithPath:CommandLine.arguments[1]))
let voice=AVURLAsset(url:URL(fileURLWithPath:CommandLine.arguments[2]))
let target=URL(fileURLWithPath:CommandLine.arguments[3])
let d=video.duration
guard CMTimeGetSeconds(d)>=6.5 else {fatalError("Vídeo muito curto")}
guard let v=video.tracks(withMediaType:.video).first,
      let a=voice.tracks(withMediaType:.audio).first else { fatalError("Vídeo ou áudio inválido") }
let offset=CMTime(seconds:0.12,preferredTimescale:600)
let available=CMTimeSubtract(d,offset)
let audioDur=CMTimeMinimum(voice.duration,available)
let composition=AVMutableComposition()
guard let vComp=composition.addMutableTrack(withMediaType:.video,preferredTrackID:kCMPersistentTrackID_Invalid),
      let aComp=composition.addMutableTrack(withMediaType:.audio,preferredTrackID:kCMPersistentTrackID_Invalid) else {
 fatalError("Falha na composição")
}
try vComp.insertTimeRange(CMTimeRange(start:.zero,duration:d),of:v,at:.zero)
vComp.preferredTransform=v.preferredTransform
try aComp.insertTimeRange(CMTimeRange(start:.zero,duration:audioDur),of:a,at:offset)
let params=AVMutableAudioMixInputParameters(track:aComp)
let fadeIn=CMTime(seconds:0.14,preferredTimescale:600)
let fadeOut=CMTime(seconds:0.22,preferredTimescale:600)
params.setVolumeRamp(fromStartVolume:0,toEndVolume:1, timeRange:CMTimeRange(start:offset,duration:fadeIn))
params.setVolume(1,at:CMTimeAdd(offset,fadeIn))
let fadeEnd=CMTimeAdd(offset,audioDur)
let fadeStart=CMTimeSubtract(fadeEnd,fadeOut)
params.setVolumeRamp(fromStartVolume:1,toEndVolume:0,timeRange:CMTimeRange(start:fadeStart,duration:fadeOut))
let mix=AVMutableAudioMix()
mix.inputParameters=[params]
if FileManager.default.fileExists(atPath:target.path){try FileManager.default.removeItem(at:target)}
guard let export=AVAssetExportSession(asset:composition,presetName:AVAssetExportPresetHighestQuality) else {
 fatalError("Export indisponível")
}
export.outputURL=target
export.outputFileType = .mp4
export.audioMix=mix
export.shouldOptimizeForNetworkUse=true
let sem=DispatchSemaphore(value:0)
export.exportAsynchronously{sem.signal()}
guard sem.wait(timeout:.now()+120) == .success && export.status == .completed else {
 fatalError("Falha ao exportar: "+(export.error?.localizedDescription ?? "timeout"))
}
print("MUX_SUCCESS",target.path,"duration",CMTimeGetSeconds(d),"narration",CMTimeGetSeconds(audioDur))
