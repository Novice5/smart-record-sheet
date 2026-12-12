package com.local.voicephoto;

import org.json.JSONArray;
import org.json.JSONObject;
import java.util.*;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;

/** Shared by Android and the JVM integration tests. No credentials or UI dependencies. */
public final class FeishuLayout {
    public interface Api { JSONObject call(String path, String method, JSONObject body) throws Exception; }
    private final Api api;
    public FeishuLayout(Api api) { this.api = api; }
    private JSONArray list(String path) throws Exception {
        JSONArray all = new JSONArray(); String page = "";
        do {
            JSONObject data = api.call(path + "?page_size=100" + page, "GET", null).getJSONObject("data");
            JSONArray items = data.getJSONArray("items");
            for (int i=0;i<items.length();i++) all.put(items.get(i));
            page = data.optBoolean("has_more") ? "&page_token=" + URLEncoder.encode(data.getString("page_token"), "UTF-8") : "";
        } while (!page.isEmpty());
        return all;
    }
    public static String viewName(String name) throws Exception {
        // Feishu rejects brackets and long view names. Hash the original to avoid truncation collisions.
        String clean = name.replaceAll("[^\\p{L}\\p{N} _（）-]", "_");
        int end=clean.offsetByCodePoints(0,Math.min(8,clean.codePointCount(0,clean.length())));
        return "模板-" + clean.substring(0,end) + "-" + DirectSyncCrypto.hash(name.getBytes(StandardCharsets.UTF_8)).substring(0,8);
    }
    public static LinkedHashMap<String,String> columns(JSONObject fields) throws Exception {
        JSONArray details = new JSONArray(fields.optString("字段明细", "[]"));
        LinkedHashMap<String,String> columns = new LinkedHashMap<>();
        for (int i=0;i<details.length();i++) {
            JSONObject f=details.getJSONObject(i);
            if ("image".equals(f.optString("type")) || "sequence".equals(f.optString("type"))) continue;
            String base="内容｜"+f.getString("label"), name=base; int n=2;
            while (columns.containsKey(name)) name=base+"（"+(n++)+"）";
            columns.put(name,f.optString("text",""));
        }
        return columns;
    }
    private JSONObject find(JSONArray items,String key,String value) throws Exception {
        for(int i=0;i<items.length();i++) if(value.equals(items.getJSONObject(i).optString(key))) return items.getJSONObject(i);
        return null;
    }
    private Set<String> savedColumns(String template) throws Exception {
        Set<String> names=new HashSet<>(); String page="";
        do {
            JSONObject condition=new JSONObject().put("field_name","模板").put("operator","is").put("value",new JSONArray().put(template));
            JSONObject body=new JSONObject().put("field_names",new JSONArray().put("字段明细")).put("automatic_fields",false).put("filter",new JSONObject().put("conjunction","and").put("conditions",new JSONArray().put(condition)));
            JSONObject data=api.call("/records/search?page_size=500"+page,"POST",body).getJSONObject("data");
            JSONArray items=data.getJSONArray("items");
            for(int i=0;i<items.length();i++) {
                Object raw=items.getJSONObject(i).getJSONObject("fields").opt("字段明细");
                String text="";
                if(raw instanceof JSONArray) { JSONArray parts=(JSONArray)raw; for(int j=0;j<parts.length();j++) text+=parts.getJSONObject(j).optString("text",""); }
                else if(raw instanceof String) text=(String)raw;
                if(!text.isEmpty()) names.addAll(columns(new JSONObject().put("字段明细",text)).keySet());
            }
            page=data.optBoolean("has_more")?"&page_token="+URLEncoder.encode(data.getString("page_token"),"UTF-8"):"";
        } while(!page.isEmpty());
        return names;
    }
    public void ensure(JSONObject row) throws Exception {
        LinkedHashMap<String,String> columns=columns(row);
        JSONArray fields=list("/fields"), views=list("/views");
        Set<String> added=new HashSet<>();
        for(String name:columns.keySet()) {
            JSONObject f=find(fields,"field_name",name);
            if(f==null) {
                try { f=api.call("/fields","POST",new JSONObject().put("field_name",name).put("type",1)).getJSONObject("data").getJSONObject("field"); }
                catch(Exception failure) { fields=list("/fields"); f=find(fields,"field_name",name); if(f==null) throw failure; }
                fields.put(f); added.add(f.getString("field_id"));
            }
            if(f.getInt("type")!=1) throw new IllegalArgumentException("飞书模板列类型不正确："+name);
        }
        JSONObject templateField=find(fields,"field_name","模板");
        if(templateField==null) throw new IllegalArgumentException("飞书缺少模板列");
        String templateId=templateField.getString("field_id"), template=row.getString("模板");
        String name=viewName(template);
        JSONObject current=null;
        for(int i=0;i<views.length();i++) {
            JSONObject v=views.getJSONObject(i);
            JSONObject d=api.call("/views/"+v.getString("view_id"),"GET",null).getJSONObject("data").getJSONObject("view");
            JSONObject prop=d.optJSONObject("property"), filter=prop==null?null:prop.optJSONObject("filter_info");
            JSONArray cs=filter==null?null:filter.optJSONArray("conditions");
            if(cs!=null && cs.length()==1 && templateId.equals(cs.getJSONObject(0).optString("field_id")) && "is".equals(cs.getJSONObject(0).optString("operator")) && new JSONArray().put(template).toString().equals(cs.getJSONObject(0).optString("value"))) { current=v; break; }
        }
        if(current==null) current=find(views,"view_name",name);
        boolean created=false;
        if(current==null) {
            try { current=api.call("/views","POST",new JSONObject().put("view_name",name).put("view_type","grid")).getJSONObject("data").getJSONObject("view"); }
            catch(Exception failure) { current=find(list("/views"),"view_name",name); if(current==null) throw failure; }
            views.put(current); created=true;
        }
        for(int i=0;i<views.length();i++) {
            JSONObject v=views.getJSONObject(i);
            String id=v.getString("view_id"); boolean target=id.equals(current.getString("view_id"));
            JSONObject detail=api.call("/views/"+id,"GET",null).getJSONObject("data").getJSONObject("view");
            JSONObject property=detail.optJSONObject("property");
            if(property==null) property=new JSONObject();
            JSONObject filter=property.optJSONObject("filter_info");
            JSONArray conditions=filter==null?null:filter.optJSONArray("conditions");
            boolean managed=conditions!=null && conditions.length()==1 && templateId.equals(conditions.getJSONObject(0).optString("field_id")) && "is".equals(conditions.getJSONObject(0).optString("operator"));
            Set<String> hidden=new HashSet<>(); JSONArray prior=property.optJSONArray("hidden_fields");
            if(prior!=null) for(int k=0;k<prior.length();k++) hidden.add(prior.getString(k));
            if(target || managed) {
                if(target && !created && !managed && !name.equals(v.optString("view_name"))) throw new IllegalArgumentException("飞书存在同名非模板视图，请修改模板名称");
                String owner=target?template:new JSONArray(conditions.getJSONObject(0).getString("value")).getString(0);
                if(target && managed && !new JSONArray().put(template).toString().equals(conditions.getJSONObject(0).optString("value"))) throw new IllegalArgumentException("飞书视图重名，请修改模板名称");
                Set<String> visible=new HashSet<>(Arrays.asList("提交人","录入时间","模板","状态","照片"));
                visible.addAll(savedColumns(owner));
                if(target) visible.addAll(columns.keySet());
                JSONArray nextHidden=new JSONArray();
                for(int k=0;k<fields.length();k++) {
                    JSONObject f=fields.getJSONObject(k);
                    if(!f.optBoolean("is_primary") && !visible.contains(f.getString("field_name"))) nextHidden.put(f.getString("field_id"));
                }
                JSONObject next=new JSONObject().put("hidden_fields",nextHidden);
                if(target) {
                    JSONObject condition=new JSONObject().put("field_id",templateId).put("operator","is").put("value",new JSONArray().put(template).toString());
                    next.put("filter_info",new JSONObject().put("conjunction","and").put("conditions",new JSONArray().put(condition)));
                }
                api.call("/views/"+id,"PATCH",new JSONObject().put("property",next));
            }
        }
        for(int i=0;i<fields.length();i++) {
            JSONObject f=fields.getJSONObject(i);
            if(f.getString("field_name").startsWith("内容｜") && f.getInt("type")==1) row.put(f.getString("field_name"),"");
        }
        for(Map.Entry<String,String> c:columns.entrySet()) row.put(c.getKey(),c.getValue());
    }
}
