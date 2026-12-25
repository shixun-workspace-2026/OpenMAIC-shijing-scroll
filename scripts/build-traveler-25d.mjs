import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { createCanvas, loadImage } from '@napi-rs/canvas';

// The eight paintings are independent views of one character. Skin each painting
// in place, so gait frames share the same face, garment, book and staff pixels.
const output = path.resolve('public/poetry/characters/traveler');
const review = path.resolve(process.argv[2] ?? 'design/traveler-25d-map');
const input = path.resolve('design/traveler-25d-v1/assets');
await mkdir(output, { recursive: true });
await mkdir(review, { recursive: true });
const W = 320, H = 384, frameCount = 16;
const specs = [
  { id: 's', x: 0, depth: 1, hem: 337, hip: 156, feet: [[115,339,31,21],[158,335,44,23]], staff: [[116,163],[105,359]] },
  { id: 'se', x: .707, depth: .707, hem: 337, hip: 156, feet: [[132,340,30,19],[159,330,45,23]], staff: [[159,156],[149,359]] },
  { id: 'e', x: 1, depth: 0, hem: 337, hip: 157, feet: [[126,340,39,20],[153,332,46,20]], staff: [[164,142],[138,359]] },
  { id: 'ne', x: .707, depth: -.707, hem: 344, hip: 157, feet: [[111,346,43,16],[171,343,28,18]], staff: [[106,162],[105,358]] },
  { id: 'n', x: 0, depth: -1, hem: 345, hip: 156, feet: [[107,346,36,19],[161,346,39,19]], staff: [[216,150],[214,358]] },
  { id: 'nw', x: -.707, depth: -.707, hem: 344, hip: 158, feet: [[107,346,43,18],[165,344,26,19]], staff: [[214,157],[227,351]] },
  { id: 'w', x: -1, depth: 0, hem: 345, hip: 158, feet: [[121,345,33,17],[138,347,45,18]], staff: [[111,157],[103,358]] },
  { id: 'sw', x: -.707, depth: .707, hem: 344, hip: 161, feet: [[115,343,40,17],[157,349,33,17]], staff: [[99,158],[95,357]] },
];

function staffX(spec, y) {
  const [[x1,y1],[x2,y2]] = spec.staff;
  return x1 + (x2-x1)*(y-y1)/(y2-y1);
}
function makeShoe(image, spec, rect, index) {
  const [x,y,w,h] = rect;
  const canvas = createCanvas(w,h), ctx=canvas.getContext('2d');
  ctx.drawImage(image,x,y,w,h,0,0,w,h);
  const pixels=ctx.getImageData(0,0,w,h);
  for(let sy=0;sy<h;sy++) for(let sx=0;sx<w;sx++) {
    const i=(sy*w+sx)*4, px=x+sx,py=y+sy;
    // Remove the long staff from shoe cutouts without punching a transparent slit.
    if(Math.abs(px-staffX(spec,py))<4) {
      const neighbor=Math.min(w-1,sx+7);
      const j=(sy*w+neighbor)*4;
      for(let k=0;k<4;k++) pixels.data[i+k]=pixels.data[j+k];
    }
    // The uppermost row blends into the trouser cuffs instead of carrying a
    // rectangular piece of the original robe around with the moving shoe.
    if(sy<3) pixels.data[i+3]=Math.round(pixels.data[i+3]*sy/3);
  }
  // Isolate the actual shoe silhouette, preserving the pale sole below its
  // dark upper instead of carrying a rectangle of robe fabric into each step.
  for (let sx = 0; sx < w; sx++) {
    let upper = -1;
    for (let sy = 0; sy < h; sy++) {
      const i = (sy*w+sx)*4;
      if (pixels.data[i+3] > 80 && Math.max(pixels.data[i],pixels.data[i+1],pixels.data[i+2]) < 145) { upper=sy; break; }
    }
    for (let sy = 0; sy < h; sy++) {
      if (upper < 0 || sy < upper-1) pixels.data[(sy*w+sx)*4+3]=0;
    }
  }
  ctx.putImageData(pixels,0,0);
  return { canvas,w,h,index };
}
function gait(phase) {
  const p=((phase%1)+1)%1;
  if(p<.6) return { forward:1-p/.6*2,lift:0,roll:p<.1?-.15*(1-p/.1):p>.46?(p-.46)/.14*.22:0 };
  const t=(p-.6)/.4;
  return { forward:-1+2*t*t*(3-2*t),lift:Math.sin(Math.PI*t),roll:.22*Math.cos(Math.PI*t) };
}

const atlas=[];
const contacts=[];
const manifest={ version:2, url:'/poetry/characters/traveler/scholar-25d-v2.webp',frameWidth:160,frameHeight:192,columns:17,rows:8,walkFrames:16,footY:180,directions:specs.map(s=>s.id),source:'Seedream direction paintings; deterministic layered gait',bytes:0 };
for(const [row,spec] of specs.entries()) {
  const image=await loadImage(await readFile(path.join(input,'stand-'+spec.id+'.webp')));
  const body=createCanvas(W,H),b=body.getContext('2d');b.drawImage(image,0,0);
  const shoes=spec.feet.map((rect,i)=>makeShoe(image,spec,rect,i));
  const staff=createCanvas(W,H),s=staff.getContext('2d');
  const [[sx1,sy1],[sx2,sy2]]=spec.staff;
  s.save();s.beginPath();s.moveTo(sx1-4,sy1-2);s.lineTo(sx1+4,sy1-2);s.lineTo(sx2+4,sy2+2);s.lineTo(sx2-4,sy2+2);s.closePath();s.clip();s.drawImage(image,0,0);s.restore();
  const pixels=b.getImageData(0,0,W,H);
  const cutoff=Math.min(spec.hem,...spec.feet.map(rect=>rect[1]));
  for(let y=sy1;y<H;y++) for(let x=0;x<W;x++) {
    const i=(y*W+x)*4;
    if(y>=cutoff) { pixels.data[i+3]=0;continue; }
    if(Math.abs(x-staffX(spec,y))<4) {
      const candidates=[x+9,x-9].filter(cx=>cx>=0&&cx<W);
      const sample=candidates.find(cx=>pixels.data[(y*W+cx)*4+3]>200);
      if(sample===undefined) pixels.data[i+3]=0;
      else {const j=(y*W+sample)*4;for(let k=0;k<4;k++)pixels.data[i+k]=pixels.data[j+k];}
    }
  }
  b.putImageData(pixels,0,0);
  const frames=[];
  // Canonical station pose is not a paused walk frame.
  const idle=createCanvas(W,H),ic=idle.getContext('2d');
  const baseline=Math.max(...spec.feet.map(([,y,,h])=>y+h));
  ic.drawImage(image,0,360-baseline);
  frames.push(idle.toBuffer('image/png'));
  for(let frame=0;frame<frameCount;frame++) {
    const phase=frame/frameCount, bob=3-3*Math.cos(phase*Math.PI*4);
    const canvas=createCanvas(W,H),ctx=canvas.getContext('2d');
    const poses=[gait(phase),gait(phase+.5)];
    const feet=poses.map((pose,i)=>{
      const separation=(i===0?-1:1)*(17*(1-Math.abs(spec.x)));
      const dx=pose.forward*58*spec.x+separation;
      const dy=pose.forward*11*spec.depth-pose.lift*25;
      return {x:spec.hip+dx,y:360+dy,pose};
    });
    const order=feet[0].y<feet[1].y?[0,1]:[1,0];
    for(const i of order) {
      const foot=feet[i],shoe=shoes[i];
      const kneeX=spec.hip+(foot.x-spec.hip)*.5+spec.x*foot.pose.lift*5;
      ctx.strokeStyle=i===order[0]?'#c3beb0':'#e2d9c8';ctx.lineWidth=15;ctx.lineJoin='round';ctx.lineCap='round';
      ctx.beginPath();ctx.moveTo(spec.hip+(i===0?-6:6),263+bob);ctx.lineTo(kneeX,307-foot.pose.lift*2);ctx.lineTo(foot.x,foot.y-shoe.h+5);ctx.stroke();
      const scale=1+foot.pose.forward*spec.depth*.035;
      ctx.save();ctx.translate(foot.x,foot.y);ctx.rotate(foot.pose.roll*spec.x);ctx.scale(scale,scale);
      ctx.drawImage(shoe.canvas,-shoe.w*.5,-shoe.h);ctx.restore();
    }
    // A continuous skirt warp with a fixed waist covers the leg roots. Retain
    // the painted folds, and let the two hem sides follow the alternating legs.
    for(let y=0;y<cutoff;y++) {
      const t=Math.max(0,Math.min(1,(y-228)/(cutoff-228)));
      const spread=Math.abs(feet[0].x-feet[1].x);
      const scale=1+t*t*(spread/650-.12);
      const sway=spec.x*Math.sin(phase*Math.PI*2-.4)*5*t;
      const width=W*scale;
      // Raise the moving hem enough to reveal ankle clearance at map size;
      // keep its waist and the character's head unchanged.
      const hemLift=t*t*(8+Math.max(poses[0].lift,poses[1].lift)*9);
      ctx.drawImage(body,0,y,W,1,(W-width)/2+sway,y+bob*(1-t*.5)-hemLift,width,1.1);
    }
    // Staff stays grounded during its support half-cycle and moves forward
    // during recovery, pivoting by only a small angle at the gripping hand.
    const staffLift=poses[0].lift*2;
    ctx.save();ctx.translate(sx1,sy1+bob);ctx.rotate(Math.sin(phase*Math.PI*2)*.014*spec.x);ctx.translate(-sx1,-sy1-staffLift);ctx.drawImage(staff,0,0);ctx.restore();
    // Preserve original gripping hand in front of the staff's upper section.
    ctx.drawImage(image,Math.max(0,sx1-13),sy1+12,30,34,Math.max(0,sx1-13),sy1+12+bob,30,34);
    frames.push(canvas.toBuffer('image/png'));
  }
  for(const [col,png] of frames.entries()) {
    const input=await sharp(png).resize(160,192).png().toBuffer();
    atlas.push({input,left:col*160,top:row*192});
    if([0,1,5,9,13].includes(col))contacts.push({input,left:[0,1,5,9,13].indexOf(col)*160,top:row*192});
  }
  await sharp({create:{width:17*160,height:192,channels:4,background:'#00000000'}})
    .composite(atlas.slice(-17).map((item,i)=>({input:item.input,left:i*160,top:0})))
    .webp({quality:91,alphaQuality:100}).toFile(path.join(review,'walk-'+spec.id+'.webp'));
}
const file=path.join(output,'scholar-25d-v2.webp');
await sharp({create:{width:17*160,height:8*192,channels:4,background:'#00000000'}}).composite(atlas)
  .webp({quality:92,alphaQuality:100}).toFile(file);
manifest.bytes=(await readFile(file)).length;
await writeFile(path.join(output,'scholar-25d-v2.json'),JSON.stringify(manifest,null,2));
await sharp({create:{width:800,height:1536,channels:3,background:'#f5efe2'}}).composite(contacts).png().toFile(path.join(review,'all-directions-motion.png'));
console.log(JSON.stringify(manifest));
