// Acelera vídeo + áudio em 1.3x mantendo pitch natural (AVFoundation Spectral).
// Uso: swift tools/velocidade-video.swift entrada.mp4 saida.mp4 1.3
import Foundation
import AVFoundation

guard CommandLine.arguments.count == 4 else { fatalError("Uso: video.mp4 saida.mp4 1.3") }
let src=URL(fileURLWithPath:CommandLine.arguments[1])
let dest=URL(fileURLWithPath:CommandLine.arguments[2])
guard let speed=Double(CommandLine.arguments[3]), speed>1.0, speed<=2.0 else {
 fatalError("Velocidade inválida")
}
let asset=AVURLAsset(url:src)
let d=asset.duration
let length=CMTimeGetSeconds(d)
guard length.isFinite && length > 1 else { fatalError("Duração inválida") }
let composition=AVMutableComposition()
try composition.insertTimeRange(CMTimeRange(start:.zero,duration:d),of:asset,at:.zero)
let newDuration=CMTimeMultiplyByFloat64(d,multiplier:1.0/speed)
composition.scaleTimeRange(CMTimeRange(start:.zero,duration:d),toDuration:newDuration)
guard let export=AVAssetExportSession(asset:composition,presetName:AVAssetExportPresetHighestQuality) else {
 fatalError("Exportação indisponível")
}
if FileManager.default.fileExists(atPath:dest.path){try FileManager.default.removeItem(at:dest)}
export.outputURL=dest
export.outputFileType = .mp4
export.audioTimePitchAlgorithm = AVAudioTimePitchAlgorithm.spectral
export.shouldOptimizeForNetworkUse=true
let semaphore=DispatchSemaphore(value:0)
export.exportAsynchronously{semaphore.signal()}
guard semaphore.wait(timeout:.now()+120) == .success && export.status == .completed else {
 fatalError("Exportação falhou: "+(export.error?.localizedDescription ?? "tempo esgotado"))
}
let file=try FileManager.default.attributesOfItem(atPath:dest.path)
print("SPEED_EXPORT_OK",dest.lastPathComponent,"speed",speed,"original",length,"expected",CMTimeGetSeconds(newDuration),"bytes",file[.size] ?? -1)
