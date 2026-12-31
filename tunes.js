// Little music-box versions of public-domain melodies. "note:beats", r = rest.
const TUNES={
 canon:{name:'Canon in D (Pachelbel)',bpm:66,m:'F#5:2 E5:2 D5:2 C#5:2 B4:2 A4:2 B4:2 C#5:2 D5:2 C#5:2 B4:2 A4:2 G4:2 F#4:2 G4:2 E4:2 D4:1 F#4:1 A4:1 G4:1 F#4:1 D4:1 F#4:1 E4:1 D4:1 B3:1 D4:1 A4:1 G4:1 B4:1 A4:1 G4:1',b:'D3:2 A2:2 B2:2 F#2:2 G2:2 D2:2 G2:2 A2:2 '.repeat(3)},
 gymno:{name:'Gymnopédie No. 1 (Satie)',bpm:74,m:'r:12 r:1 F#5:1 A5:1 G5:1 F#5:1 C#5:1 B4:1 C#5:1 D5:1 A4:3 F#4:12',b:'G2:1 B3+D4+F#4:2 D2:1 A3+C#4+F#4:2 '.repeat(5)},
 elise:{name:'Für Elise (Beethoven)',bpm:140,m:'E5:1 D#5:1 E5:1 D#5:1 E5:1 B4:1 D5:1 C5:1 A4:3 C4:1 E4:1 A4:1 B4:3 E4:1 G#4:1 B4:1 C5:3 E4:1 E5:1 D#5:1 E5:1 D#5:1 E5:1 B4:1 D5:1 C5:1 A4:3 C4:1 E4:1 A4:1 B4:3 E4:1 C5:1 B4:1 A4:6',b:'r:8 A2:1 E3:1 A3:3 r:1 E2:1 E3:1 G#3:3 r:1 A2:1 E3:1 A3:3 r:7 A2:1 E3:1 A3:3 r:1 E2:1 E3:1 G#3:3 r:1 A2:1 E3:1 A3:4'},
 lullaby:{name:'Lullaby (Brahms)',bpm:84,m:'A4:.5 A4:.5 C5:1.5 A4:.5 A4:1 C5:2 A4:.5 C5:.5 F5:1 E5:1.5 D5:.5 D5:1 C5:1 G4:.5 A4:.5 A#4:1 G4:1 G4:.5 A4:.5 A#4:2 G4:.5 A#4:.5 E5:.5 D5:.5 C5:1 E5:1 F5:3',b:'r:1 F3:1 A3+C4:2 F3:1 A3+C4:2 F3:1 A3+C4:2 F3:1 A3+C4:2 C3:1 G3+A#3:2 C3:1 G3+A#3:2 C3:1 G3+A#3:2 F3:3'}
};
const box={ctx:null,out:null,t:0,
 stop(){clearTimeout(this.t);if(this.out){try{this.out.disconnect()}catch{}this.out=null}},
 play(k){this.stop();const T=TUNES[k]||TUNES.canon,c=this.ctx||(this.ctx=new(window.AudioContext||window.webkitAudioContext)());c.resume();
  const out=this.out=c.createGain();out.gain.value=.5;out.connect(c.destination);
  const f=n=>{const m=/^([A-G]#?)(\d)$/.exec(n);return 440*2**((['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'].indexOf(m[1])+12*(m[2]-4)-9)/12)};
  const hit=(n,t,v)=>[[1,v,1.9],[4,v*.18,.5]].forEach(([x,g,d])=>{const o=c.createOscillator(),a=c.createGain();o.frequency.value=f(n)*x;a.gain.setValueAtTime(0,t);a.gain.linearRampToValueAtTime(g,t+.006);a.gain.exponentialRampToValueAtTime(.0001,t+d);o.connect(a).connect(out);o.start(t);o.stop(t+d)});
  const go=()=>{const t0=c.currentTime+.1;let end=0;for(const[s,v]of[[T.m,.4],[T.b,.17]]){let t=0;for(const w of s.trim().split(/\s+/)){const[n,d]=w.split(':');if(n!=='r')n.split('+').forEach(x=>hit(x,t0+t,v));t+=d*60/T.bpm}end=Math.max(end,t)}this.t=setTimeout(go,end*1000+500)};go()}
};
