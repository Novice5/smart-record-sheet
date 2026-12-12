package com.local.voicephoto.test;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.core.app.ActivityScenario;
import androidx.test.platform.app.InstrumentationRegistry;
import com.local.voicephoto.MainActivity;
import java.util.concurrent.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import org.json.*;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class RecordedTemplateDemo {
 private ActivityScenario<MainActivity> scenario;
 private String js(String code)throws Exception {
  CountDownLatch done=new CountDownLatch(1);String[] result={null};
  scenario.onActivity(a->a.getBridge().getWebView().evaluateJavascript(code,v->{result[0]=v;done.countDown();}));
  assertTrue(done.await(10,TimeUnit.SECONDS));return result[0];
 }
 private void until(String expression,int seconds)throws Exception {
  for(int i=0;i<seconds*2;i++){if("true".equals(js(expression)))return;Thread.sleep(500);}fail("Timed out: "+expression);
 }
 private void click(String selector)throws Exception {js("document.querySelector("+JSONObject.quote(selector)+").click()");Thread.sleep(600);}
 private void show(String expression)throws Exception {js(expression+".scrollIntoView({block:'center',behavior:'smooth'})");Thread.sleep(650);}
 private String field(JSONObject f)throws Exception {
  String key=f.getString("key"),label=f.getString("label");
  if(key.equals("problem"))return "document.querySelector('#processProblemInput')";
  if(key.equals("content"))return "document.querySelector('#processContentInput')";
  return "Array.from(document.querySelectorAll('[data-custom-module]')).find(e=>e.querySelector('.field-title').textContent==="+JSONObject.quote(label)+").querySelector('[data-custom-input]')";
 }
 @Test public void recordThroughInstalledApp()throws Exception {
  int index=Integer.parseInt(InstrumentationRegistry.getArguments().getString("caseIndex","0"));
  android.content.Context ctx=InstrumentationRegistry.getInstrumentation().getTargetContext();
  java.io.File dir=ctx.getExternalFilesDir(null);
  JSONObject fixture=new JSONObject(new String(Files.readAllBytes(new java.io.File(dir,"video-demo-fixtures.json").toPath()),StandardCharsets.UTF_8));
  JSONObject format=fixture.getJSONArray("cases").getJSONObject(index);
  scenario=ActivityScenario.launch(MainActivity.class);
  try {
   until("!!document.querySelector('#teamSyncNameSave') && !!document.querySelector('[data-tc-new]')",30);
   until("!!document.querySelector('#teamSyncIdentity').textContent && !document.querySelector('#teamSyncNowBtn').disabled && !document.querySelector('#teamSyncStatus').textContent.includes('未连接') && !document.querySelector('#teamSyncStatus').textContent.includes('暂不可用')",60);
   Thread.sleep(1000);
   js("Array.from(document.querySelectorAll('.bottom-nav button')).find(b=>b.textContent.includes('同步设置')).click()");Thread.sleep(800);
   js("document.querySelector('#teamSyncName').value='录屏演示用户1030'");click("#teamSyncNameSave");Thread.sleep(600);
   assertEquals("true",js("document.querySelector('#teamSyncIdentity').textContent.includes('录屏演示用户1030')"));
   click("[data-tc-close]");click(".bottom-nav [data-app-page='template']");
   String id=format.getString("id");
   if(format.optBoolean("custom")) {
    click("[data-tc-new]");until("!!document.querySelector('[data-te-import-file]')",10);
    String payload=new JSONObject().put("kind","voice-photo-process-template").put("version",1).put("template",format).toString();
    js("(()=>{const d=new DataTransfer();d.items.add(new File(["+JSONObject.quote(payload)+"],'设备巡检.template.json',{type:'application/json'}));const e=document.querySelector('[data-te-import-file]');e.files=d.files;e.dispatchEvent(new Event('change',{bubbles:true}));})()");
    until("document.querySelector('#teName').value.startsWith('录屏自建设备巡检')",10);Thread.sleep(1500);click("[data-te-save]");until("!document.querySelector('.te-editor')",10);
    String raw=js("Array.from(document.querySelector('#processQuickFormatSelect').options).filter(o=>o.textContent.startsWith('录屏自建设备巡检')).at(-1).value");
    id=new JSONArray("["+raw+"]").getString(0);
   }
   String preview="[data-tc-preview='"+id+"']";
   show("document.querySelector("+JSONObject.quote(preview)+")");click(preview);Thread.sleep(1000);click("[data-tc-use='"+id+"']");
   until("document.querySelector('#processPage').classList.contains('is-active')",10);
   JSONArray fs=format.getJSONArray("fields"),values=format.getJSONArray("values");
   for(int i=0;i<fs.length();i++) {
    JSONObject f=fs.getJSONObject(i);if(!f.optBoolean("enabled",true)||f.getString("type").equals("sequence"))continue;
    String type=f.getString("type");
    if(type.equals("image")) {
     String key=f.getString("key");
     String input=key.equals("images")?"document.querySelector('#processLocalImageInput')":"Array.from(document.querySelectorAll('[data-custom-module]')).find(e=>e.querySelector('.field-title').textContent==="+JSONObject.quote(f.getString("label"))+").querySelector('input[type=file]')";
     String section=key.equals("images")?"document.querySelector('#processImageSection')":"("+input+").closest('section')";
     show(section);
     js("(()=>{const bytes=Uint8Array.from(atob("+JSONObject.quote(fixture.getString("photo"))+"),c=>c.charCodeAt(0));const d=new DataTransfer();d.items.add(new File([bytes],'演示图片.png',{type:'image/png'}));const e="+input+";e.files=d.files;e.dispatchEvent(new Event('change',{bubbles:true}));})()");
     until("("+section+").querySelectorAll('.photo-item img').length>0",15);Thread.sleep(900);
    } else {
     String value="【录屏演示】"+f.getString("label");
     for(int v=0;v<values.length();v++)if(values.getJSONObject(v).getString("label").equals(f.getString("label")))value=values.getJSONObject(v).getString("value");
     String target=field(f);show(target);
     js("(()=>{const e="+target+";e.value="+JSONObject.quote(value)+";e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));})()");Thread.sleep(900);
    }
   }
   show("document.querySelector('#addProcessRowBtn')");Thread.sleep(1200);click("#addProcessRowBtn");Thread.sleep(1500);
   js("window.__videoRecord=null;(()=>{const r=indexedDB.open('voice-photo-local-db',1);r.onsuccess=()=>{const db=r.result;const q=db.transaction('app_state').objectStore('app_state').get('records');q.onsuccess=()=>{window.__videoRecord=q.result.processRecords.at(-1);db.close()}}})()");
   until("!!window.__videoRecord",10);
   assertEquals("true",js("window.__videoRecord.formatId === "+JSONObject.quote(id)));
   js("Array.from(document.querySelectorAll('.bottom-nav button')).find(b=>b.textContent.includes('同步设置')).click()");Thread.sleep(700);
   // All synchronization is performed by the installed App queue and real Capacitor bridge.
   js("document.querySelector('#teamSyncNowBtn').click()");
   String query="window.__videoAck=false;(()=>{const r=indexedDB.open('voice-photo-local-db',1);r.onsuccess=()=>{const db=r.result;const q=db.transaction('app_state').objectStore('app_state').get('feishu-direct-sync');q.onsuccess=()=>{const x=q.result?.value?.entries?.['process:'+window.__videoRecord.id];window.__videoAck=!!x&&x.acknowledged>=x.version;db.close()}}})()";
   boolean synced=false;
   for(int i=0;i<120;i++){js(query);Thread.sleep(1000);if("true".equals(js("window.__videoAck"))){synced=true;break;}}
   assertTrue("App queue did not acknowledge record: "+js("document.querySelector('#teamSyncStatus').textContent"),synced);
   Thread.sleep(3500);
   String record=js("JSON.stringify(window.__videoRecord)");String decoded=new JSONArray("["+record+"]").getString(0);
   Files.write(new java.io.File(dir,"video-result-"+index+".json").toPath(),decoded.getBytes(StandardCharsets.UTF_8));
   android.graphics.Bitmap image=InstrumentationRegistry.getInstrumentation().getUiAutomation().takeScreenshot();
   try(java.io.FileOutputStream out=new java.io.FileOutputStream(new java.io.File(dir,"video-result-"+index+".png"))){image.compress(android.graphics.Bitmap.CompressFormat.PNG,100,out);}
   System.out.println("PASS actual App UI and sync queue: "+format.getString("name"));
  } finally {scenario.close();}
 }
}
