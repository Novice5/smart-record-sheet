package com.local.voicephoto;
import java.net.URI;
import java.net.http.*;
import java.time.Duration;
import java.io.*;
import org.json.*;

public class LayoutLiveCheck {
 public static void main(String[] args) throws Exception {
  JSONObject input=new JSONObject(new BufferedReader(new InputStreamReader(System.in, java.nio.charset.StandardCharsets.UTF_8)).readLine());
  String root=input.getString("root"), token=input.getString("token");
  if(!root.matches("https://open\\.feishu\\.cn/open-apis/bitable/v1/apps/[a-zA-Z0-9]+/tables/[a-zA-Z0-9]+")) throw new Exception("invalid destination");
  HttpClient client=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(20)).build();
  FeishuLayout layout=new FeishuLayout((path,method,body)->{
   HttpRequest request=HttpRequest.newBuilder(URI.create(root+path)).timeout(Duration.ofSeconds(45)).header("Authorization","Bearer "+token).header("Content-Type","application/json").method(method,body==null?HttpRequest.BodyPublishers.noBody():HttpRequest.BodyPublishers.ofString(body.toString())).build();
   JSONObject response=new JSONObject(client.send(request,HttpResponse.BodyHandlers.ofString()).body());
   if(response.optInt("code")!=0)throw new Exception("Feishu code "+response.optInt("code"));
   return response;
  });
  JSONObject fields=input.getJSONObject("fields");layout.ensure(fields);
  System.setOut(new java.io.PrintStream(System.out,true,java.nio.charset.StandardCharsets.UTF_8));
  System.out.println(fields);
 }
}
