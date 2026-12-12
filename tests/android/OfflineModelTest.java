package com.local.voicephoto.test;
import android.content.Context;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import com.getcapacitor.*;
import com.local.voicephoto.OfflineAsrPlugin;
import java.util.concurrent.*;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;
@RunWith(AndroidJUnit4.class)
public class OfflineModelTest {
 static class P extends OfflineAsrPlugin { final Context c;P(Context c){this.c=c;}@Override public Context getContext(){return c;} }
 static class R extends PluginCall {
  CountDownLatch done=new CountDownLatch(1);JSObject result;String error;
  R(String method){super(null,"OfflineAsr","model-test",method,new JSObject());}
  @Override public void resolve(JSObject r){result=r;done.countDown();}
  @Override public void reject(String message,Exception cause){error=message;done.countDown();}
  @Override public void reject(String message){error=message;done.countDown();}
 }
 @Test public void bundledModelLoads()throws Exception {
  androidx.test.core.app.ActivityScenario<com.local.voicephoto.MainActivity> scenario=androidx.test.core.app.ActivityScenario.launch(com.local.voicephoto.MainActivity.class);
  OfflineAsrPlugin[] holder=new OfflineAsrPlugin[1];
  scenario.onActivity(a->holder[0]=(OfflineAsrPlugin)a.getBridge().getPlugin("OfflineAsr").getInstance());
  OfflineAsrPlugin plugin=holder[0];
  R available=new R("isAvailable");plugin.isAvailable(available);assertTrue(available.result.getBoolean("installed"));
  R load=new R("prepareModel");plugin.prepareModel(load);assertTrue("model loading timed out",load.done.await(180,TimeUnit.SECONDS));assertNull(load.error);
  String state=load.result.getString("status");
  for(int i=0;i<180 && !"ready".equals(state);i++){Thread.sleep(1000);R status=new R("getModelStatus");plugin.getModelStatus(status);state=status.result.getString("status");}
  assertEquals("ready",state);
  System.out.println("PASS bundled offline model loaded with real App Activity and WebView active");
  scenario.close();
 }
}
