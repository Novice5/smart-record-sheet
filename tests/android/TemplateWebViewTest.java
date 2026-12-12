package com.local.voicephoto.test;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.core.app.ActivityScenario;
import androidx.test.platform.app.InstrumentationRegistry;
import com.local.voicephoto.MainActivity;
import java.util.concurrent.*;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.json.JSONObject;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class TemplateWebViewTest {
 private ActivityScenario<MainActivity> scenario;
 private String js(String code)throws Exception {
  CountDownLatch done=new CountDownLatch(1);String[] value={null};
  scenario.onActivity(a->a.getBridge().getWebView().evaluateJavascript(code,result->{value[0]=result;done.countDown();}));
  assertTrue(done.await(10,TimeUnit.SECONDS));return value[0];
 }
 private void until(String expression)throws Exception {
  for(int i=0;i<100;i++){if("true".equals(js(expression)))return;Thread.sleep(200);}fail("Timed out: "+expression);
 }
 @Test public void newAndImportedTemplatesPersist()throws Exception {
  scenario=ActivityScenario.launch(MainActivity.class);
  try {
   until("!!document.querySelector('[data-tc-new]')");
   js("document.querySelector('[data-tc-new]').click()");
   until("!!document.querySelector('[data-te-import]')");
   android.graphics.Bitmap editorShot=InstrumentationRegistry.getInstrumentation().getUiAutomation().takeScreenshot();
   try(java.io.FileOutputStream output=new java.io.FileOutputStream(new java.io.File(InstrumentationRegistry.getInstrumentation().getTargetContext().getExternalFilesDir(null),"new-template-import-entry.png"))){editorShot.compress(android.graphics.Bitmap.CompressFormat.PNG,100,output);}

   js("document.querySelector('#teName').value='模拟器自建模板';document.querySelector('#teName').dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('[data-te-save]').click()");
   until("!document.querySelector('.te-editor')");
   until("document.querySelector('#templateList').textContent.includes('模拟器自建模板')");
   js("document.querySelector('[data-tc-new]').click()");
   until("!!document.querySelector('[data-te-import-file]')");
   js("(()=>{const d=new DataTransfer();d.items.add(new File(['not json'],'bad.json',{type:'application/json'}));const i=document.querySelector('[data-te-import-file]');i.files=d.files;i.dispatchEvent(new Event('change',{bubbles:true}));})()");
   until("!document.querySelector('#teError').hidden");
   assertEquals("\"我的新模板\"",js("document.querySelector('#teName').value"));
   String json="{\"kind\":\"voice-photo-process-template\",\"version\":1,\"template\":{\"name\":\"模拟器自建导入验证\",\"fields\":[{\"key\":\"custom_a\",\"label\":\"自建检查项\",\"displayName\":\"自定义模块\",\"type\":\"voice\",\"enabled\":true},{\"key\":\"custom_b\",\"label\":\"判断\",\"type\":\"option\",\"enabled\":true,\"options\":[\"合格\",\"不合格\"]},{\"key\":\"images\",\"label\":\"现场照片\",\"type\":\"image\",\"enabled\":true}]}}";
   js("(()=>{const d=new DataTransfer();d.items.add(new File(["+JSONObject.quote(json)+"],'self-created.template.json',{type:'application/json'}));const i=document.querySelector('[data-te-import-file]');i.files=d.files;i.dispatchEvent(new Event('change',{bubbles:true}));})()");
   until("document.querySelector('#teName').value.startsWith('模拟器自建导入验证')");
   assertEquals("3",js("document.querySelectorAll('.te-module').length"));
   assertEquals("true",js("document.querySelector('.te-modules').textContent.includes('自定义模块')"));
   js("document.querySelector('[data-te-save]').click()");
   until("!document.querySelector('.te-editor')");
   js("location.reload()");
   until("!!document.querySelector('#templateList') && document.querySelector('#templateList').textContent.includes('模拟器自建导入验证')");
   android.graphics.Bitmap bitmap=InstrumentationRegistry.getInstrumentation().getUiAutomation().takeScreenshot();
   java.io.File out=new java.io.File(InstrumentationRegistry.getInstrumentation().getTargetContext().getExternalFilesDir(null),"template-import-emulator.png");
   try(java.io.FileOutputStream stream=new java.io.FileOutputStream(out)){bitmap.compress(android.graphics.Bitmap.CompressFormat.PNG,100,stream);}
   System.out.println("PASS Android WebView: new template, invalid file, self-created template import, field names and reload persistence");
  }finally{scenario.close();}
 }
}
