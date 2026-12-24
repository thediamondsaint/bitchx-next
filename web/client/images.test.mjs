import {test} from "node:test";
import assert from "node:assert/strict";
import {imageLinks} from "./public/images.mjs";
test("find direct image links, keep a query and strip wrapping punctuation and fragments",()=>{
 assert.deepEqual(imageLinks('Photos (https://photos.example/a.JPG?token=a#top), "https://other.example/a.webp"'),[
   {url:"https://photos.example/a.JPG?token=a",host:"photos.example"},{url:"https://other.example/a.webp",host:"other.example"}]);
 assert.equal(imageLinks("https://images.example/a.avif https://images.example/a.avif https://images.example/b.gif https://images.example/c.png").length,2);
});
test("do not preview local, URL-credential, non-HTTPS, or non-image destinations",()=>{
 for(const x of ["http://img.example/a.png","https://user:pass@img.example/a.png","https://localhost/a.png","https://app.local/a.png","https://192.168.1.20/a.png","https://0x7f000001/a.png","https://[::1]/a.png","https://img.example:444/a.png","https://img.example/a.svg","https://img.example/a.html?fake=.png","javascript:alert(1)","ftp://img.example/a.png","https://foo.example\\bar.png"]){
  assert.deepEqual(imageLinks(x),[],x);
 }
});
