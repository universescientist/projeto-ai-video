// mede RMS/peak de áudio REAL decodificado, por segundo, para garantir voz audível na montagem
import Foundation
import AVFoundation
guard CommandLine.arguments.count>=2 else {fatalError("usage file.mp4 [file2.mp4]...")}
for filename in CommandLine.arguments.dropFirst() {
 let asset=AVURLAsset(url:URL(fileURLWithPath:filename))
 guard let audio=asset.tracks(withMediaType:.audio).first else {print("NO_AUDIO",filename);continue}
 do {
 let reader=try AVAssetReader(asset:asset)
 let output=AVAssetReaderTrackOutput(track:audio,outputSettings:[
  AVFormatIDKey:kAudioFormatLinearPCM,
  AVLinearPCMIsFloatKey:true,
  AVLinearPCMBitDepthKey:32,
  AVLinearPCMIsNonInterleaved:false,
  AVLinearPCMIsBigEndianKey:false
 ])
 guard reader.canAdd(output) else {print("CANNOT_ADD_AUDIO",filename);continue}
 reader.add(output)
 guard reader.startReading() else {print("READER_ERROR",reader.error?.localizedDescription ?? "unknown");continue}
 var buckets:[Int:(sum:Double, samples:Int,peak:Double)]=[:]
 var numBuffers=0, totalSamples=0
 while let sample=output.copyNextSampleBuffer() {
  let pts=CMTimeGetSeconds(CMSampleBufferGetPresentationTimeStamp(sample))
  guard let data=CMSampleBufferGetDataBuffer(sample) else {continue}
  let len=CMBlockBufferGetDataLength(data)
  guard len>=4 else {continue}
  var bytes=[UInt8](repeating:0,count:len)
  let err=bytes.withUnsafeMutableBytes{CMBlockBufferCopyDataBytes(data,atOffset:0,dataLength:len,destination:$0.baseAddress!)}
  if err != 0 {continue}
  var sum:Double=0,peak:Double=0, n=0
  bytes.withUnsafeBytes { raw in
   let vals=raw.bindMemory(to:Float.self)
   for val in vals {
    let v=Double(val)
    if v.isFinite {sum += v*v;peak=max(peak,abs(v));n+=1}
   }
  }
  let bucket=max(0,Int(floor(pts)))
  var current=buckets[bucket] ?? (sum:0.0,samples:0,peak:0.0)
  current.sum += sum;current.samples += n;current.peak=max(current.peak,peak)
  buckets[bucket]=current;numBuffers += 1;totalSamples += n
 }
 print("FILE",URL(fileURLWithPath:filename).lastPathComponent,"status",reader.status.rawValue,"buffers",numBuffers,"samples",totalSamples)
 for i in buckets.keys.sorted() {
   let b=buckets[i]!
   let rms=sqrt(b.sum/Double(max(1,b.samples)))
   let db=20*log10(max(0.0000001,rms))
   print(String(format:"SEC_%02d rmsDbFS=%+.1f peak=%.3f samples=%d",i,db,b.peak,b.samples))
 }
 } catch {print("ERR",filename,error)}
}
