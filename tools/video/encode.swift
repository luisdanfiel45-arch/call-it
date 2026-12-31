// encode <frames folder> <audio.wav> <out.mp4> <fps>: joins numbered JPEG frames and a WAV into an H.264 MP4.
import AVFoundation
import CoreGraphics
import ImageIO

let a = CommandLine.arguments
let frames = try FileManager.default.contentsOfDirectory(atPath: a[1]).filter { $0.hasSuffix(".jpg") }.sorted()
let fps = Int32(a[4])!
let out = URL(fileURLWithPath: a[3])
try? FileManager.default.removeItem(at: out)

func load(_ name: String) -> CGImage {
    let url = URL(fileURLWithPath: a[1]).appendingPathComponent(name) as CFURL
    return CGImageSourceCreateImageAtIndex(CGImageSourceCreateWithURL(url, nil)!, 0, nil)!
}
let first = load(frames[0])
let (w, h) = (first.width, first.height)

let writer = try AVAssetWriter(outputURL: out, fileType: .mp4)
let video = AVAssetWriterInput(mediaType: .video, outputSettings: [
    AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: w, AVVideoHeightKey: h,
    AVVideoCompressionPropertiesKey: [AVVideoAverageBitRateKey: 7_000_000, AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel],
])
let pixels = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: video, sourcePixelBufferAttributes: [
    kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA, kCVPixelBufferWidthKey as String: w, kCVPixelBufferHeightKey as String: h,
])
let audio = AVAssetWriterInput(mediaType: .audio, outputSettings: [
    AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: 48000, AVNumberOfChannelsKey: 2, AVEncoderBitRateKey: 160_000,
])
writer.add(video)
writer.add(audio)

let asset = AVURLAsset(url: URL(fileURLWithPath: a[2]))
let reader = try AVAssetReader(asset: asset)
let track = try await asset.loadTracks(withMediaType: .audio)[0]
let samples = AVAssetReaderTrackOutput(track: track, outputSettings: [AVFormatIDKey: kAudioFormatLinearPCM, AVLinearPCMBitDepthKey: 16, AVLinearPCMIsFloatKey: false, AVLinearPCMIsBigEndianKey: false, AVLinearPCMIsNonInterleaved: false])
reader.add(samples)
reader.startReading()
writer.startWriting()
writer.startSession(atSourceTime: .zero)

let group = DispatchGroup()
group.enter()
var i = 0
video.requestMediaDataWhenReady(on: DispatchQueue(label: "video")) {
    while video.isReadyForMoreMediaData {
        if i >= frames.count { video.markAsFinished(); group.leave(); return }
        autoreleasepool {
            var buffer: CVPixelBuffer?
            CVPixelBufferPoolCreatePixelBuffer(nil, pixels.pixelBufferPool!, &buffer)
            CVPixelBufferLockBaseAddress(buffer!, [])
            let ctx = CGContext(data: CVPixelBufferGetBaseAddress(buffer!), width: w, height: h, bitsPerComponent: 8, bytesPerRow: CVPixelBufferGetBytesPerRow(buffer!),
                space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue)!
            ctx.draw(load(frames[i]), in: CGRect(x: 0, y: 0, width: w, height: h))
            CVPixelBufferUnlockBaseAddress(buffer!, [])
            pixels.append(buffer!, withPresentationTime: CMTime(value: Int64(i), timescale: fps))
        }
        i += 1
    }
}
group.enter()
audio.requestMediaDataWhenReady(on: DispatchQueue(label: "audio")) {
    while audio.isReadyForMoreMediaData {
        guard let s = samples.copyNextSampleBuffer() else { audio.markAsFinished(); group.leave(); return }
        audio.append(s)
    }
}
await withCheckedContinuation { done in group.notify(queue: .global()) { done.resume() } }
await writer.finishWriting()
if writer.status != .completed { fatalError(String(describing: writer.error)) }
print("\(out.lastPathComponent): \(frames.count) frames, \(Double(frames.count) / Double(fps)) s, \(w)x\(h)")
