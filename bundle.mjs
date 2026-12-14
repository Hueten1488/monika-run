// Run "node bundle.mjs" to create a portable version with no external dependencies.
import { readFileSync, writeFileSync } from 'node:fs';
const read = file => readFileSync(file, 'utf8');
const types = {webp:'image/webp',svg:'image/svg+xml',woff2:'font/woff2'};
const uri = name => 'data:'+types[name.split('.').pop()]+';base64,'+readFileSync('assets/'+name).toString('base64');
const images = ['park.webp','monika.webp','run.webp','olympus.webp','pugRun.webp','puddle.svg','treat.svg','bee.svg','hurdle.svg','flag.svg'];
const inline = source => source.replace(/assets\/([\w.-]+)/g, (_, name) => uri(name));
const css = inline(read('style.css').replace('background:url(assets/park.webp) center/cover','background:#91e6f4'));
const script = 'window.embeddedAssets='+JSON.stringify(Object.fromEntries(images.map(name=>[name,uri(name)])))+';\n'+read('course.js')+';\n'+read('game.js');
const html = inline(read('index.html'))
  .replace('<link rel="stylesheet" href="style.css?v=4">',()=>'<style>'+css+'</style>')
  .replace('<script defer src="course.js?v=4"></script>','')
  .replace('<script defer src="game.js?v=4"></script>','')
  .replace('</body>',()=>'<script>\n'+script+'\n</script>\n<!--\n'+read('assets/Nunito-LICENSE.txt')+'\n-->\n</body>');
writeFileSync('Моника.html',html);
