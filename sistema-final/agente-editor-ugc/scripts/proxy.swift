// Cria uma cópia leve de um vídeo (menor resolução e bitrate) só para análise por IA.
// O original não é alterado. Uso: proxy <entrada> <saida.mp4>
import AVFoundation

let a = CommandLine.arguments
guard a.count >= 3 else { FileHandle.standardError.write("uso: proxy entrada saida.mp4\n".data(using: .utf8)!); exit(2) }
let saida = URL(fileURLWithPath: a[2])
try? FileManager.default.removeItem(at: saida)
let asset = AVURLAsset(url: URL(fileURLWithPath: a[1]))
guard let exp = AVAssetExportSession(asset: asset, presetName: AVAssetExportPresetMediumQuality) else { exit(1) }
exp.outputURL = saida
exp.outputFileType = .mp4
exp.shouldOptimizeForNetworkUse = true
let sem = DispatchSemaphore(value: 0)
exp.exportAsynchronously { sem.signal() }
sem.wait()
if exp.status != .completed {
  FileHandle.standardError.write("falha: \(exp.error?.localizedDescription ?? "desconhecida")\n".data(using: .utf8)!); exit(1)
}
