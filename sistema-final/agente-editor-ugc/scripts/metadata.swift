// Metadados técnicos em JSON para automação de QA e decisão de áudio.
import Foundation
import AVFoundation
guard CommandLine.arguments.count>=2 else {fatalError("Uso: metadata.swift media.mp4")}
let a=AVURLAsset(url:URL(fileURLWithPath:CommandLine.arguments[1]))
let d=CMTimeGetSeconds(a.duration)
let v=a.tracks(withMediaType:.video).first
let audio=a.tracks(withMediaType:.audio).first
let r=v.map {CGRect(origin:.zero,size:$0.naturalSize).applying($0.preferredTransform)} ?? .zero
var detail:[String:Any]=[
 "path":CommandLine.arguments[1],
 "duration":d,
 "hasVideo":v != nil,
 "hasAudio":audio != nil,
 "audioTracks":a.tracks(withMediaType:.audio).count,
 "videoTracks":a.tracks(withMediaType:.video).count,
 "width":abs(r.width),"height":abs(r.height),
 "fps":v?.nominalFrameRate ?? 0
]
if let track=audio {
 detail["audioDuration"]=CMTimeGetSeconds(track.timeRange.duration)
 if let format=track.formatDescriptions.first{
  let desc=format as! CMAudioFormatDescription
  if let basic=CMAudioFormatDescriptionGetStreamBasicDescription(desc) {
   detail["sampleRate"]=basic.pointee.mSampleRate
   detail["channels"]=basic.pointee.mChannelsPerFrame
  }
 }
}
if let data=try? JSONSerialization.data(withJSONObject:detail,options:[.sortedKeys]),
 let s=String(data:data,encoding:.utf8){print(s)}else{fatalError("JSON serialization failed")}
