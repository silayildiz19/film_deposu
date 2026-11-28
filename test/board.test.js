import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import worker from '../dist/server/index.js';

function setup() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(new URL('../drizzle/0000_films.sql', import.meta.url),'utf8'));
  const db = {
    prepare(sql) {
      const statement = sqlite.prepare(sql);
      const query = (...args) => ({
        bind: query,
        first: async () => statement.get(...args),
        all: async () => ({results:statement.all(...args)}),
        run: async () => statement.run(...args)
      });
      return query();
    },
    async batch(queries) {
      return Promise.all(queries.map(query=>query.all()));
    }
  };
  const password = 'local-test-admin-secret';
  const origin = 'https://test.example';
  const call = (path,body,cookie) => worker.fetch(new Request(origin+path,{
    method: body === undefined ? 'GET' : 'POST',
    headers:{origin,'content-type':'application/json',...(cookie?{cookie}:{})},
    body: body===undefined ? undefined : JSON.stringify(body)
  }),{DB:db,ADMIN_PASSWORD:password});
  return {call,password};
}

test('submissions and linked recommendations are shared and grouped by category',async()=>{
  const {call}=setup();
  const first = await call('/api/films',{title:'Ters Yüz',director:'Pete Docter',genre:'Animasyon'});
  assert.equal(first.status,201);
  const {id} = await first.json();
  assert.equal((await call('/api/films',{title:'Coco',director:'Lee Unkrich',genre:'Dram',parent:id})).status,400);
  assert.equal((await call('/api/films',{title:'Coco',director:'Lee Unkrich',genre:'Animasyon',parent:id})).status,201);
  assert.equal((await call('/api/films',{title:' ters yüz ',director:'Pete Docter',genre:'Animasyon'})).status,409);
  const data=await (await call('/api/board')).json();
  assert.equal(data.films.length,2);
  assert.equal(data.films.find(s=>s.title==='Coco').parent_title,'Ters Yüz');
});

test('admin can hide a film and close submissions, while visitors cannot',async()=>{
  const {call,password}=setup();
  const {id} = await (await call('/api/films',{title:'Coco',director:'Lee Unkrich',genre:'Dram'})).json();
  assert.equal((await call('/api/admin/film',{id,hidden:true})).status,401);
  assert.equal((await call('/api/admin/login',{password:'wrong'})).status,401);
  const login=await call('/api/admin/login',{password});
  assert.equal(login.status,200);
  const cookie=login.headers.get('set-cookie').split(';')[0];
  assert.equal((await call('/api/admin/film',{id,hidden:true},cookie)).status,200);
  assert.equal((await (await call('/api/board')).json()).films.length,0);
  assert.equal((await (await call('/api/admin/board',undefined,cookie)).json()).films[0].hidden,1);
  assert.equal((await call('/api/admin/settings',{open:false},cookie)).status,200);
  assert.equal((await call('/api/films',{title:'Jurassic Park',director:'Steven Spielberg',genre:'Macera'})).status,409);
});
