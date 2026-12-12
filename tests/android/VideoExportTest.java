package com.local.voicephoto.test;
import android.media.*;
import android.graphics.Bitmap;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.json.*;
import java.io.*;
import java.nio.*;
import java.nio.file.Files;
import java.nio.charset.StandardCharsets;
import static org.junit.Assert.*;
@RunWith(AndroidJUnit4.class)
public class VideoExportTest {
 @Test public void validateAndConcatenateScreenRecordings()throws Exception {
  File dir=InstrumentationRegistry.getInstrumentation().getTargetContext().getExternalFilesDir(null);
  File output=new File(dir,"all-templates-full.mp4");
  MediaMuxer muxer=new MediaMuxer(output.getPath(),MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4);
  int track=-1;long offset=0;JSONArray results=new JSONArray();byte[] first0=null,first1=null;
  try {
   for(int i=1;i<=7;i++){
    String name=String.format(java.util.Locale.ROOT,"template-%02d",i);File file=new File(dir,name+".mp4");
    MediaMetadataRetriever retriever=new MediaMetadataRetriever();retriever.setDataSource(file.getPath());
    long ms=Long.parseLong(retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION));
    assertTrue(ms>5000&&ms<180000);
    assertEquals("720",retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH));
    assertEquals("1600",retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT));
    for(long time:new long[]{1000000L,ms*500,Math.max(1000000L,(ms-2500)*1000)}){
     Bitmap frame=retriever.getFrameAtTime(time,MediaMetadataRetriever.OPTION_CLOSEST);assertNotNull("Undecodable video "+name,frame);
     if(time==ms*500)try(FileOutputStream out=new FileOutputStream(new File(dir,name+"-mid.png"))){frame.compress(Bitmap.CompressFormat.PNG,100,out);}frame.recycle();
    }
    retriever.release();
    MediaExtractor ex=new MediaExtractor();ex.setDataSource(file.getPath());int video=-1;
    for(int n=0;n<ex.getTrackCount();n++)if(ex.getTrackFormat(n).getString(MediaFormat.KEY_MIME).startsWith("video/")){video=n;break;}
    assertTrue(video>=0);MediaFormat format=ex.getTrackFormat(video);
    byte[] csd0=bytes(format.getByteBuffer("csd-0")),csd1=bytes(format.getByteBuffer("csd-1"));
    if(track<0){first0=csd0;first1=csd1;track=muxer.addTrack(format);muxer.start();}else{assertArrayEquals(first0,csd0);assertArrayEquals(first1,csd1);}
    ex.selectTrack(video);ByteBuffer buffer=ByteBuffer.allocate(4*1024*1024);MediaCodec.BufferInfo info=new MediaCodec.BufferInfo();long first=-1,last=0;
    while(true){buffer.clear();int size=ex.readSampleData(buffer,0);if(size<0)break;long t=ex.getSampleTime();if(first<0)first=t;last=t-first;info.set(0,size,offset+last,ex.getSampleFlags());muxer.writeSampleData(track,buffer,info);ex.advance();}
    ex.release();offset+=Math.max(ms*1000,last+33333);
    results.put(new JSONObject().put("file",name).put("seconds",ms/1000.0).put("framesVerified",3).put("samplesCopied",true));
   }
   muxer.stop();
  } finally {muxer.release();}
  Files.write(new File(dir,"video-media-validation.json").toPath(),results.toString(2).getBytes(StandardCharsets.UTF_8));
  MediaMetadataRetriever joined=new MediaMetadataRetriever();joined.setDataSource(output.getPath());assertNotNull(joined.getFrameAtTime(offset/2,MediaMetadataRetriever.OPTION_CLOSEST));joined.release();
  System.out.println("PASS 7 original videos decoded at start/middle/end and concatenated without speed change");
 }
 private byte[] bytes(ByteBuffer b){if(b==null)return new byte[0];ByteBuffer c=b.duplicate();byte[] v=new byte[c.remaining()];c.get(v);return v;}
}
