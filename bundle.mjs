// Run "node bundle.mjs" before publishing. The same inputs produce the same URLs.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
const read = file => readFileSync(file, 'utf8');
const digest = data => createHash('sha256').update(data).digest('hex').slice(0,16);
const types = {webp:'image/webp',svg:'image/svg+xml',woff2:'font/woff2'};
const assets = readdirSync('assets').filter(name=>types[name.split('.').pop()]).sort();
const assetVersion = digest(assets.map(name=>name+':'+digest(readFileSync('assets/'+name))).join('\n'));
const assetURL = /assets\/([\w.-]+)(?:\?v=[a-f0-9]+)?/g;
const tagAssets = source => source.replace(assetURL,'assets/$1?v='+assetVersion);
const css = tagAssets(read('style.css'));
const template = tagAssets(read('index.html'))
  .replace(/data-build="[^"]*"/,'data-build=""')
  .replace(/data-assets="[^"]*"/,'data-assets="'+assetVersion+'"')
  .replace(/(src|href)="([\w.-]+\.(?:css|js))(?:\?v=[a-f0-9]+)?"/g,(_,attr,file)=>
    attr+'="'+file+'?v='+digest(file==='style.css' ? css : read(file))+'"');
const html = template.replace('data-build=""','data-build="'+digest(template)+'"');

for(const [file,source] of [['index.html',html],['style.css',css]]) {
  if(read(file)===source) continue;
  if(process.argv.includes('--check')) throw Error('Run node bundle.mjs to update '+file);
  writeFileSync(file,source);
}
if(process.argv.includes('--check')) process.exit(0);

// The portable copy contains no network update requests or external dependencies.
const uri = name => 'data:'+types[name.split('.').pop()]+';base64,'+readFileSync('assets/'+name).toString('base64');
const images = ['park.webp','monika.webp','run.webp','olympus.webp','pugRun.webp','puddle.svg','treat.svg','bee.svg','hurdle.svg','flag.svg','stack.svg','gate.svg','ball.svg','note.svg','jetpack.svg','magnet.svg','shield.svg','heart.svg','clock.svg'];
const inline = source => source.replace(assetURL, (_, name) => uri(name));
const styles = inline(css.replace(/background:url\(assets\/park\.webp\?v=\w+\) center\/cover/,'background:#91e6f4'));
const script = 'window.embeddedAssets='+JSON.stringify(Object.fromEntries(images.map(name=>[name,uri(name)])))+';\n'+read('course.js')+';\n'+read('gestures.js')+';\n'+read('game.js');
const portable = inline(html)
  .replace(/<link rel="stylesheet" href="style\.css\?v=\w+">/,()=>'<style>'+styles+'</style>')
  .replace(/<script defer src="(?:course|gestures|game|updates)\.js\?v=\w+"><\/script>/g,'')
  .replace('</body>',()=>'<script>\n'+script+'\n</script>\n<!--\n'+read('assets/Nunito-LICENSE.txt')+'\n-->\n</body>');
writeFileSync('Моника.html',portable);
