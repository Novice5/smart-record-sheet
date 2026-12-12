package com.local.voicephoto;
import org.json.*;
import java.util.*;
public class LayoutUnitCheck {
 static void check(boolean b){if(!b)throw new AssertionError();}
 public static void main(String[] args)throws Exception{
  String x=FeishuLayout.viewName("[自建]同一前缀同一前缀同一前缀AAAA");
  String y=FeishuLayout.viewName("[自建]同一前缀同一前缀同一前缀BBBB");
  check(!x.equals(y));check(x.codePointCount(0,x.length())<=20);
  JSONArray f=new JSONArray();for(String label:new String[]{"重复","重复","重复（2）"})f.put(new JSONObject().put("label",label).put("type","voice").put("text",label));
  check(FeishuLayout.columns(new JSONObject().put("字段明细",f.toString())).size()==3);
  final JSONArray fields=new JSONArray().put(new JSONObject().put("field_id","primary").put("field_name","同步编号").put("type",1).put("is_primary",true)).put(new JSONObject().put("field_id","template").put("field_name","模板").put("type",1));
  final JSONArray views=new JSONArray();final boolean[] fail={true};final int[] creates={0};
  FeishuLayout layout=new FeishuLayout((path,method,body)->{
   JSONObject data=new JSONObject();
   if(path.startsWith("/fields?")) data.put("items",fields);
   else if(path.equals("/fields")){JSONObject created=new JSONObject(body.toString()).put("field_id","field"+fields.length());fields.put(created);data.put("field",created);}
   else if(path.startsWith("/records/search"))data.put("items",new JSONArray());
   else if(path.startsWith("/views?"))data.put("items",views);
   else if(path.equals("/views")){creates[0]++;JSONObject v=new JSONObject(body.toString()).put("view_id","view1").put("property",new JSONObject());views.put(v);data.put("view",v);}
   else if(path.equals("/views/view1")&&method.equals("GET"))data.put("view",views.getJSONObject(0));
   else if(method.equals("PATCH")){if(fail[0]){fail[0]=false;throw new Exception("simulated network failure");}views.getJSONObject(0).put("property",body.getJSONObject("property"));}
   else throw new Exception("unexpected call");
   return new JSONObject().put("data",data);
  });
  JSONObject row=new JSONObject().put("模板","重试模板").put("字段明细",f.toString());
  try{layout.ensure(row);throw new AssertionError("expected transient failure");}catch(Exception expected){}
  layout.ensure(row);layout.ensure(row);check(creates[0]==1);check(row.has("内容｜重复（2）（2）"));
  System.out.println("PASS native naming, duplicate labels, view creation failure/retry and idempotence");
 }
}
