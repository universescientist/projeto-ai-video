// Preserve native spoken voice of the CTA video; +3.5 dB linear gain and trim near-silent tail.
import Foundation
import AVFoundation
guard CommandLine.arguments.count == 3 else {fatalError("usage: input.mp4 output.mp4")}
let src=URL(fileURLWithPath:CommandLine.arguments[1])
let dest=URL(fileURLWithPath:CommandLine.arguments[2])
let asset=AVURLAsset(url:src)
guard let v=asset.tracks(withMediaType:.video).first,
      let a=asset.tracks(withMediaType:.audio).first else {fatalError("Faltam vídeo ou fala original")}
let dur=CMTime(seconds:6.52,preferredTimescale:600)
guard CMTimeCompare(asset.duration,dur)>0 else {fatalError("Clip not long enough")}
let c=AVMutableComposition()
guard let vt=c.addMutableTrack(withMediaType:.video,preferredTrackID:kCMPersistentTrackID_Invalid),
      let at=c.addMutableTrack(withMediaType:.audio,preferredTrackID:kCMPersistentTrackID_Invalid)
else {fatalError("Tracks")}
try vt.insertTimeRange(CMTimeRange(start:.zero,duration:dur),of:v,at:.zero)
try at.insertTimeRange(CMTimeRange(start:.zero,duration:dur),of:a,at:.zero)
vt.preferredTransform=v.preferredTransform
let gain=AVMutableAudioMixInputParameters(track:at)
// Volume +3.52 dB, clip original peak < 0.49.
gain.setVolume(1.5,at:.zero)
let fade=CMTime(seconds:0.19,preferredTimescale:600)
gain.setVolumeRamp(fromStartVolume:1.5,toEndVolume:0.0,
 timeRange:CMTimeRange(start:CMTimeSubtract(dur,fade),duration:fade))
let mix=AVMutableAudioMix()
mix.inputParameters=[gain]
if FileManager.default.fileExists(atPath:dest.path){try FileManager.default.removeItem(at:dest)}
guard let exp=AVAssetExportSession(asset:c,presetName:AVAssetExportPresetHighestQuality) else {fatalError("No exporter")}
exp.outputURL=dest;exp.outputFileType = .mp4;exp.audioMix=mix
exp.shouldOptimizeForNetworkUse=true
let sem=DispatchSemaphore(value:0)
exp.exportAsynchronously {sem.signal()}
guard sem.wait(timeout:.now()+120) == .success && exp.status == .completed else {
 fatalError("Export error "+(exp.error?.localizedDescription ?? "timeout"))
}
print("CTA_NATIVE_AUDIO_GAIN_TRIM_OK",dest.path,"duration",CMTimeGetSeconds(dur),"gain",1.5,"noExtraNarration",true)
