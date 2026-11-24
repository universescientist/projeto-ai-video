// Extração universal de áudio MP4/MOV -> M4A (para Whisper).
import Foundation
import AVFoundation
guard CommandLine.arguments.count == 3 else {fatalError("Uso: extrair-audio.swift video.mp4 saida.m4a")}
let asset=AVURLAsset(url:URL(fileURLWithPath:CommandLine.arguments[1]))
let target=URL(fileURLWithPath:CommandLine.arguments[2])
guard let track=asset.tracks(withMediaType:.audio).first else {fatalError("Vídeo sem faixa de áudio")}
let composition=AVMutableComposition()
guard let audio=composition.addMutableTrack(withMediaType:.audio,preferredTrackID:kCMPersistentTrackID_Invalid) else {fatalError("Falha de composição")}
try audio.insertTimeRange(CMTimeRange(start:.zero,duration:track.timeRange.duration),of:track,at:.zero)
try? FileManager.default.removeItem(at:target)
guard let session=AVAssetExportSession(asset:composition,presetName:AVAssetExportPresetAppleM4A) else {fatalError("Export áudio indisponível")}
session.outputURL=target;session.outputFileType = .m4a
let done=DispatchSemaphore(value:0)
session.exportAsynchronously {done.signal()}
guard done.wait(timeout:.now()+150) == .success && session.status == .completed else {fatalError("Falha ao extrair áudio: "+(session.error?.localizedDescription ?? "timeout"))}
print("EXTRAIR_AUDIO_OK",target.path,CMTimeGetSeconds(composition.duration))
