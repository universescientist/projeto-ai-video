// Normaliza a faixa de áudio de uma montagem com vários AAC sample descriptions.
// Decodifica todos os frames em PCM, recria PTS contínuos e reencoda UMA faixa AAC 48k estéreo.
// Uso: swift tools/reparar-audio-ugc.swift fonte.mp4 audio-normalizado.m4a video-final.mp4
import Foundation
import AVFoundation
import CoreMedia
import AudioToolbox

guard CommandLine.arguments.count == 4 else { fatalError("Uso: fonte.mp4 audio.m4a final.mp4") }
let source = URL(fileURLWithPath:CommandLine.arguments[1])
let pcmAAC = URL(fileURLWithPath:CommandLine.arguments[2])
let finalURL = URL(fileURLWithPath:CommandLine.arguments[3])
let asset = AVURLAsset(url:source)
guard let audio=asset.tracks(withMediaType:.audio).first,
      let video=asset.tracks(withMediaType:.video).first else {fatalError("Fonte sem audio e/ou vídeo")}
let duration=CMTimeGetSeconds(asset.duration)
guard duration>0.5 && duration<3600 else {fatalError("Duração fonte inesperada \(duration)")}
try? FileManager.default.removeItem(at:pcmAAC)

let reader=try AVAssetReader(asset:asset)
let readerOutput=AVAssetReaderTrackOutput(track:audio,outputSettings:[
 AVFormatIDKey:kAudioFormatLinearPCM,
 AVSampleRateKey:48000,
 AVNumberOfChannelsKey:2,
 AVLinearPCMBitDepthKey:32,
 AVLinearPCMIsFloatKey:true,
 AVLinearPCMIsBigEndianKey:false,
 AVLinearPCMIsNonInterleaved:false
])
readerOutput.alwaysCopiesSampleData=false
guard reader.canAdd(readerOutput) else { fatalError("Não aceita saída PCM") }
reader.add(readerOutput)

let writer=try AVAssetWriter(outputURL:pcmAAC,fileType:.m4a)
let writerInput=AVAssetWriterInput(mediaType:.audio,outputSettings:[
 AVFormatIDKey:kAudioFormatMPEG4AAC,
 AVSampleRateKey:48000,
 AVNumberOfChannelsKey:2,
 AVEncoderBitRateKey:192000
])
writerInput.expectsMediaDataInRealTime=false
guard writer.canAdd(writerInput) else {fatalError("Não aceita AAC")}
writer.add(writerInput)

guard reader.startReading() else {fatalError("Reader: \(reader.error?.localizedDescription ?? "unknown")")}
guard writer.startWriting() else {fatalError("Writer: \(writer.error?.localizedDescription ?? "unknown")")}
writer.startSession(atSourceTime:.zero)
var count=0
var totalFrames:Int64=0
let rate:Int32=48000
while let sb=readerOutput.copyNextSampleBuffer() {
 while !writerInput.isReadyForMoreMediaData {Thread.sleep(forTimeInterval:0.001)}
 let n=CMSampleBufferGetNumSamples(sb)
 guard n>0 else {continue}
 let pts=CMTime(value:totalFrames,timescale:rate)
 let dur=CMTime(value:Int64(n),timescale:rate)
 var timing=CMSampleTimingInfo(duration:dur,presentationTimeStamp:pts,decodeTimeStamp:.invalid)
 var retimed:CMSampleBuffer?
 let err=CMSampleBufferCreateCopyWithNewTiming(allocator:kCFAllocatorDefault,sampleBuffer:sb,sampleTimingEntryCount:1,sampleTimingArray:&timing,sampleBufferOut:&retimed)
 guard err==noErr,let adjusted=retimed else {fatalError("Retiming error: \(err) at \(count)")}
 guard writerInput.append(adjusted) else {fatalError("AAC append: \(writer.error?.localizedDescription ?? "unknown")")}
 totalFrames += Int64(n);count += 1
 if count % 80 == 0 {print("PCM_RETIME",count,"frames",totalFrames)}
}
guard reader.status == .completed else {fatalError("Audio decode not completed: \(reader.error?.localizedDescription ?? "unknown")")}
writerInput.markAsFinished()
let completed=DispatchSemaphore(value:0)
writer.finishWriting {completed.signal()}
guard completed.wait(timeout:.now()+150) == .success && writer.status == .completed else {fatalError("AAC failed: \(writer.error?.localizedDescription ?? "timeout")")}
let totalSec=Double(totalFrames)/Double(rate)
guard abs(totalSec-duration)<0.25 else {fatalError("Audio length mismatched \(totalSec) vs video \(duration)")}
print("NORMALIZED_AAC_OK",pcmAAC.lastPathComponent,"decodedFrames",totalFrames,"seconds",totalSec,"buffers",count)

let cleanAudioAsset=AVURLAsset(url:pcmAAC)
guard let cleanAudio=cleanAudioAsset.tracks(withMediaType:.audio).first else {fatalError("New m4a missing audio")}
let composition=AVMutableComposition()
guard let vt=composition.addMutableTrack(withMediaType:.video,preferredTrackID:kCMPersistentTrackID_Invalid),
      let at=composition.addMutableTrack(withMediaType:.audio,preferredTrackID:kCMPersistentTrackID_Invalid)
 else {fatalError("MP4 composition failed")}
try vt.insertTimeRange(CMTimeRange(start:.zero,duration:asset.duration),of:video,at:.zero)
vt.preferredTransform=video.preferredTransform
try at.insertTimeRange(CMTimeRange(start:.zero,duration:CMTimeMinimum(cleanAudioAsset.duration,asset.duration)),of:cleanAudio,at:.zero)
try? FileManager.default.removeItem(at:finalURL)
guard let export=AVAssetExportSession(asset:composition,presetName:AVAssetExportPresetHighestQuality) else {fatalError("MP4 export session failed")}
export.outputURL=finalURL; export.outputFileType = .mp4
export.shouldOptimizeForNetworkUse=true
let done=DispatchSemaphore(value:0)
export.exportAsynchronously {done.signal()}
guard done.wait(timeout: .now() + 150) == .success && export.status == .completed else {
 fatalError("Final mux failed: \(export.error?.localizedDescription ?? "timeout")")
}
let af=AVURLAsset(url:finalURL)
let fileMeta=try FileManager.default.attributesOfItem(atPath:finalURL.path)
print("REPAIRED_VIDEO_OK",finalURL.lastPathComponent,"videoSeconds",CMTimeGetSeconds(af.duration),"size",fileMeta[.size] ?? 0)
