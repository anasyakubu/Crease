import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import { Collection, MongoClient } from "mongodb";
import { S3Client, PutObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";

test("upload survives missing AI keys, reloads from storage, and can be analyzed again", async (t) => {
  process.env.S3_BUCKET="test-bucket";
  for(const key of ["OPENAI_API_KEY","ANTHROPIC_API_KEY","DEEPSEEK_API_KEY"])delete process.env[key];
  const records=new Map(), images=new Map<string,Buffer>();
  t.mock.method(MongoClient.prototype,"connect",async()=>({}));
  t.mock.method(Collection.prototype,"insertOne",async(row)=>{records.set(row._id,structuredClone(row));return {acknowledged:true};});
  t.mock.method(Collection.prototype,"findOne",async({_id})=>structuredClone(records.get(_id)));
  t.mock.method(Collection.prototype,"find",()=>({sort:()=>({toArray:async()=>Array.from(records.values())})}));
  t.mock.method(Collection.prototype,"updateOne",async({_id},patch)=>{const row=records.get(_id);Object.assign(row,patch.$set);for(const field in patch.$unset)delete row[field];return {acknowledged:true};});
  t.mock.method(S3Client.prototype,"send",async(command)=>{
    if(command instanceof PutObjectCommand){images.set(command.input.Key!,Buffer.from(command.input.Body as Uint8Array));return {};}
    if(command instanceof GetObjectCommand)return {Body:{transformToByteArray:async()=>images.get(command.input.Key!)}};
    throw new Error("Unexpected storage command");
  });
  const {default:app}=await import("../src/app.js");
  const server=app.listen(0,"127.0.0.1");
  await once(server,"listening");
  t.after(()=>new Promise<void>(resolve=>server.close(()=>resolve())));
  const base="http://127.0.0.1:"+(server.address() as AddressInfo).port;
  const localFetch=fetch;
  const headers={"X-Crease-Request":"board"};
  const data=new FormData();
  data.set("title","Test composition");data.set("section","Hero");data.set("source","https://www.pinterest.com/");
  const bytes=await readFile(new URL("../../web/public/plates/robin.jpg",import.meta.url));
  data.set("image",new Blob([new Uint8Array(bytes)],{type:"image/jpeg"}),"hero.jpg");
  const save=await localFetch(base+"/api/clips",{method:"POST",headers,body:data});
  assert.equal(save.status,201);
  const doc=await save.json();
  assert.match(doc.error,/provider key/);assert.equal(records.size,1);assert.equal(images.size,1);
  assert.equal((await (await localFetch(base+"/api/clips")).json())[0].id,doc.id);
  const preview=await localFetch(base+doc.image);assert.equal(preview.headers.get("content-type"),"image/jpeg");assert.ok((await preview.arrayBuffer()).byteLength>1000);
  process.env.OPENAI_API_KEY="fixture";
  const analysis={layout:"Centered",typography:"Heavy sans",palette:["#FFCC00"],spacing:"24px rhythm",imagery:"Polaroid",components:"Title and CTA",responsive:"Stack",prompt:"Build the section."};
  t.mock.method(globalThis,"fetch",async()=>Response.json({choices:[{message:{content:JSON.stringify(analysis)}}]}));
  const retry=await localFetch(base+"/api/clips/"+doc.id+"/analyze",{method:"POST",headers});
  assert.equal(retry.status,200);assert.deepEqual((await retry.json()).analysis,analysis);
  const persisted=await (await localFetch(base+"/api/clips")).json();
  assert.equal(persisted.length,1);assert.equal(persisted[0].error,undefined);assert.equal(persisted[0].analysis.prompt,analysis.prompt);
});
