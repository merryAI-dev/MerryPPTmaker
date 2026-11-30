#!/usr/bin/env node
/* 시험용 가짜 claude: 받은 프롬프트에서 대상 장을 찾아 제목을 바꾸고, claude -p 의 stream-json 처럼 알린다.
   진짜 claude 를 부르지 않고 작업대 ↔ CLI 연결(권한 인자, 작업 폴더, 진행 알림, 답)을 시험한다. */
import fs from 'node:fs';
const argv = process.argv.slice(2); const prompt = argv[argv.indexOf('-p') + 1] || '';
const out = (o) => process.stdout.write(JSON.stringify(o) + '\n');
fs.writeFileSync('fake-claude-args.json', JSON.stringify({ argv, cwd: process.cwd() }));
const m = /대상 장: (\d+)쪽 = (\S+)/.exec(prompt);
if (!m) { out({ type: 'result', result: '어느 장인지 알려 주세요.', is_error: false }); process.exit(0); }
out({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Read', input: { file_path: m[2] } }] } });
const src = fs.readFileSync(m[2], 'utf8');
fs.writeFileSync(m[2], src.replace(/(<div class="pp-claim">[\s\S]*?<h1>)[\s\S]*?(<\/h1>)/, '$1가짜 claude 가 고친 제목$2'));
out({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Edit', input: { file_path: m[2] } }] } });
out({ type: 'result', result: `${m[1]}쪽 제목을 고쳤습니다.`, is_error: false });
