// Restores the original scene ambience under the ElevenLabs kitchen voiceover.
// Preserve the already approved notification visuals and continuous single-take picture.
// swift tools/ugc-mix-ambiente-narracao.swift visual.mp4 ambiente-original.mp4 voz.mp3 output.mp4
import Foundation
import AVFoundation
guard CommandLine.arguments.count == 5 else {fatalError("Use visual.mp4 rawScene.mp4 voice.mp3 output.mp4")}
let visual=AVURLAsset(url:URL(fileURLWithPath:CommandLine.arguments[1]))
let ambient=AVURLAsset(url:URL(fileURLWithPath:CommandLine.arguments[2]))
let voice=AVURLAsset(url:URL(fileURLWithPath:CommandLine.arguments[3]))
let dest=URL(fileURLWithPath:CommandLine.arguments[4])
guard let videoTrack=visual.tracks(withMediaType:.video).first,
      let ambientTrack=ambient.tracks(withMediaType:.audio).first,
      let voiceTrack=voice.tracks(withMediaType:.audio).first
else {fatalError("Missing video, ambience or voice track")}
let duration=videoTrack.timeRange.duration
let d=CMTimeGetSeconds(duration)
guard d>=9.8 && d<=10.2 else {fatalError("Expected 10s kitchen scene")}
let offset=CMTime(seconds:0.12,preferredTimescale:600)
let narrationDuration=CMTimeMinimum(voice.duration,CMTimeSubtract(duration,offset))
let c=AVMutableComposition()
guard let v=c.addMutableTrack(withMediaType:.video,preferredTrackID:kCMPersistentTrackID_Invalid),
      let a=c.addMutableTrack(withMediaType:.audio,preferredTrackID:kCMPersistentTrackID_Invalid),
      let n=c.addMutableTrack(withMediaType:.audio,preferredTrackID:kCMPersistentTrackID_Invalid) else {fatalError("Composition tracks")}
try v.insertTimeRange(CMTimeRange(start:.zero,duration:duration),of:videoTrack,at:.zero)
v.preferredTransform=videoTrack.preferredTransform
try a.insertTimeRange(CMTimeRange(start:.zero,duration:CMTimeMinimum(ambientTrack.timeRange.duration,duration)),of:ambientTrack,at:.zero)
try n.insertTimeRange(CMTimeRange(start:.zero,duration:narrationDuration),of:voiceTrack,at:offset)
func at(_ secs:Double)->CMTime {CMTime(seconds:secs,preferredTimescale:600)}
let pa=AVMutableAudioMixInputParameters(track:a)
// 0-7.4: original sink sound and synthesized phone notification are soft under the narration.
// 7.4-end: smoothly lift authentic room tone instead of leaving two seconds of digital silence.
pa.setVolume(0.0,at:.zero)
pa.setVolumeRamp(fromStartVolume:0.0,toEndVolume:0.48,timeRange:CMTimeRange(start:.zero,duration:at(0.2)))
pa.setVolume(0.48,at:at(0.2))
pa.setVolumeRamp(fromStartVolume:0.48,toEndVolume:2.0,timeRange:CMTimeRange(start:at(7.35),duration:at(1.15)))
pa.setVolume(2.0,at:at(8.50))
pa.setVolumeRamp(fromStartVolume:2.0,toEndVolume:0.0,timeRange:CMTimeRange(start:CMTimeSubtract(duration,at(0.35)),duration:at(0.35)))
let pn=AVMutableAudioMixInputParameters(track:n)
pn.setVolume(0.0,at:offset)
pn.setVolumeRamp(fromStartVolume:0.0,toEndVolume:1.24,timeRange:CMTimeRange(start:offset,duration:at(0.14)))
pn.setVolume(1.24,at:CMTimeAdd(offset,at(0.14)))
let voiceEnd=CMTimeAdd(offset,narrationDuration)
pn.setVolumeRamp(fromStartVolume:1.24,toEndVolume:0.0,
 timeRange:CMTimeRange(start:CMTimeSubtract(voiceEnd,at(0.22)),duration:at(0.22)))
let mix=AVMutableAudioMix();mix.inputParameters=[pa,pn]
if FileManager.default.fileExists(atPath:dest.path){try FileManager.default.removeItem(at:dest)}
guard let export=AVAssetExportSession(asset:c,presetName:AVAssetExportPresetHighestQuality) else {fatalError("Missing exporter")}
export.outputFileType = .mp4;export.outputURL=dest;export.audioMix=mix;export.shouldOptimizeForNetworkUse=true
let sem=DispatchSemaphore(value:0)
export.exportAsynchronously {sem.signal()}
guard sem.wait(timeout:.now()+120) == .success && export.status == .completed else {fatalError("Export: "+(export.error?.localizedDescription ?? "timeout"))}
print("KITCHEN_MIX_OK",dest.lastPathComponent,"seconds",d,"voice",CMTimeGetSeconds(narrationDuration),"ambient_full_length",true)
