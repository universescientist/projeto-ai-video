// Corta um trecho de um vídeo (com áudio), sem recomprimir quando possível.
// Uso: cortar <entrada> <saida.mp4> <duracao> [inicio]
//   cortar v.mp4 out.mp4 7        -> primeiros 7s
//   cortar v.mp4 out.mp4 5 12.5   -> de 12,5s a 17,5s
import AVFoundation

let a = CommandLine.arguments
guard a.count >= 4, let dur = Double(a[3]) else { FileHandle.standardError.write("uso: cortar entrada saida.mp4 duracao [inicio]\n".data(using: .utf8)!); exit(2) }
let inicio = a.count >= 5 ? (Double(a[4]) ?? 0) : 0
let saida = URL(fileURLWithPath: a[2])
try? FileManager.default.removeItem(at: saida)
let asset = AVURLAsset(url: URL(fileURLWithPath: a[1]))
// Passthrough mantém a qualidade original; se o formato não permitir, recomprime em alta qualidade.
let preset = AVAssetExportSession.exportPresets(compatibleWith: asset).contains(AVAssetExportPresetPassthrough) ? AVAssetExportPresetPassthrough : AVAssetExportPresetHighestQuality
guard let exp = AVAssetExportSession(asset: asset, presetName: preset) else { exit(1) }
exp.outputURL = saida
exp.outputFileType = .mp4
exp.timeRange = CMTimeRange(start: CMTime(seconds: inicio, preferredTimescale: 600), duration: CMTime(seconds: dur, preferredTimescale: 600))
let sem = DispatchSemaphore(value: 0)
exp.exportAsynchronously { sem.signal() }
sem.wait()
if exp.status != .completed {
  FileHandle.standardError.write("falha: \(exp.error?.localizedDescription ?? "desconhecida")\n".data(using: .utf8)!); exit(1)
}
