// Junta vários MP4 (vídeo + áudio) em sequência num único MP4, usando só AVFoundation.
// Uso: montagem <saida.mp4> <cena1.mp4> <cena2.mp4> ...
import AVFoundation

let a = CommandLine.arguments
guard a.count >= 3 else { FileHandle.standardError.write("uso: montagem saida.mp4 entrada1.mp4 ...\n".data(using: .utf8)!); exit(2) }
let output = URL(fileURLWithPath: a[1])
try? FileManager.default.removeItem(at: output)

let comp = AVMutableComposition()
guard let vTrack = comp.addMutableTrack(withMediaType: .video, preferredTrackID: kCMPersistentTrackID_Invalid),
      let aTrack = comp.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid) else { exit(1) }

var cursor = CMTime.zero
var transformSet = false
for p in a.dropFirst(2) {
  let asset = AVURLAsset(url: URL(fileURLWithPath: p))
  guard let v = asset.tracks(withMediaType: .video).first else {
    FileHandle.standardError.write("sem vídeo: \(p)\n".data(using: .utf8)!); exit(1)
  }
  // Usa a duração da trilha de vídeo, para áudio e vídeo ficarem alinhados em cada corte.
  let range = CMTimeRange(start: .zero, duration: v.timeRange.duration)
  try! vTrack.insertTimeRange(range, of: v, at: cursor)
  if !transformSet { vTrack.preferredTransform = v.preferredTransform; transformSet = true }
  if let au = asset.tracks(withMediaType: .audio).first {
    let aRange = CMTimeRange(start: .zero, duration: CMTimeMinimum(au.timeRange.duration, range.duration))
    try! aTrack.insertTimeRange(aRange, of: au, at: cursor)
  }
  cursor = CMTimeAdd(cursor, range.duration)
}

guard let exp = AVAssetExportSession(asset: comp, presetName: AVAssetExportPresetHighestQuality) else { exit(1) }
exp.outputURL = output
exp.outputFileType = .mp4
let sem = DispatchSemaphore(value: 0)
exp.exportAsynchronously { sem.signal() }
sem.wait()
if exp.status != .completed {
  FileHandle.standardError.write("falha: \(exp.error?.localizedDescription ?? "desconhecida")\n".data(using: .utf8)!); exit(1)
}
