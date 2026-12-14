# Marketing / "innovation" soundtrack: 120 BPM 4/4 (one bar = 2.0 s = 8 eighths of 0.25 s), D major, 30 s. Original, synthesized.
import numpy as np, scipy.signal as sg, wave
SR=44100; DUR=30.0; N=int(SR*(DUR+3.0)); BAR=2.0; B=0.5; S8=0.25; S16=0.125
rng=np.random.default_rng(23)
dL=np.zeros(N); dR=np.zeros(N)      # dry (kick, snare, clap, hats, fx)
mL=np.zeros(N); mR=np.zeros(N)      # music bus: pad, arp, bass  (gets sidechain)
wL=np.zeros(N); wR=np.zeros(N)      # reverb send
def mid(m): return 440.0*2**((m-69)/12)
def put(bus,sig,t0,pan=0.0,g=1.0):
    i=int(round(t0*SR)); 
    if i<0 or i>=N: return
    n=min(len(sig),N-i); a=(pan+1)*np.pi/4
    L,R={'d':(dL,dR),'m':(mL,mR),'w':(wL,wR)}[bus]
    L[i:i+n]+=sig[:n]*np.cos(a)*g; R[i:i+n]+=sig[:n]*np.sin(a)*g
def hp(x,fc): return sg.sosfilt(sg.butter(2,fc,'high',fs=SR,output='sos'),x)
def lp(x,fc): return sg.sosfilt(sg.butter(2,fc,'low',fs=SR,output='sos'),x)
def bp(x,a,b): return sg.sosfilt(sg.butter(2,[a,b],'band',fs=SR,output='sos'),x)
def kick(a=1.0):
    t=np.arange(int(SR*0.36))/SR; f=46+130*np.exp(-t*34); ph=2*np.pi*np.cumsum(f)/SR
    s=np.sin(ph)*np.exp(-t*9.5)+0.25*rng.standard_normal(len(t))*np.exp(-t*500)
    return s*a
def clap(a=1.0):
    n=int(SR*0.28); t=np.arange(n)/SR; s=np.zeros(n)
    for d in (0.0,0.011,0.023):
        i=int(d*SR); m=min(n-i,int(SR*0.06)); s[i:i+m]+=rng.standard_normal(m)*np.exp(-np.arange(m)/SR*180)
    s+=rng.standard_normal(n)*np.exp(-t*20)*0.5
    return bp(s,900,7500)*a*1.4
def hat(open_=False,a=1.0):
    n=int(SR*(0.22 if open_ else 0.05)); t=np.arange(n)/SR
    s=hp(rng.standard_normal(n),7000)*np.exp(-t*(16 if open_ else 90))
    return s*a
def snare(a=1.0):
    n=int(SR*0.2); t=np.arange(n)/SR
    s=bp(rng.standard_normal(n),1500,9000)*np.exp(-t*24)+0.6*np.sin(2*np.pi*190*t)*np.exp(-t*30)
    return s*a
def click(a=1.0):
    out=np.zeros(int(SR*0.1))
    for t0,fc,g,d in ((0.0,3600,1.0,380),(0.036,2300,0.65,300)):
        n=int(SR*0.03); x=bp(rng.standard_normal(n),fc*0.6,min(fc*1.6,18000))*np.exp(-np.arange(n)/SR*d)
        i=int(t0*SR); out[i:i+n]+=x*g*a
    return out
def pluck(f,dur=0.28,a=1.0):
    t=np.arange(int(SR*dur))/SR; s=np.zeros(len(t)); H=int(min(16,15000/f))
    for h in range(1,H+1): s+=(1.0/h)*np.sin(2*np.pi*f*h*t+0.3*h)*np.exp(-t*(7+1.7*h))
    s+=0.35*np.sin(2*np.pi*f*t)*np.exp(-t*9)
    return s*a*(1-np.exp(-t*900))
def pad_note(f,dur,a=1.0):
    t=np.arange(int(SR*dur))/SR; s=np.zeros(len(t)); H=int(min(22,12000/f))
    for det in (-0.09,0.0,0.09):
        ff=f*2**(det/12); ph0=rng.uniform(0,6)
        for h in range(1,H+1): s+=(1.0/h)*np.sin(2*np.pi*ff*h*t+ph0*h)
    e=np.minimum(1,t/0.25)*np.minimum(1,(dur-t)/0.25)
    return s*e*a/3
def bass(f,dur=0.22,a=1.0):
    t=np.arange(int(SR*dur))/SR; s=np.zeros(len(t))
    for h in range(1,9): s+=(1.0/h)*np.sin(2*np.pi*f*h*t)*np.exp(-t*(2+4.0*h))
    s+=0.9*np.sin(2*np.pi*f*t)
    return s*a*np.minimum(1,t/0.004)*np.minimum(1,(dur-t)/0.02)
def riser(dur,a=1.0,f0=300,f1=6000):
    n=int(SR*dur); t=np.arange(n)/SR; x=rng.standard_normal(n); out=np.zeros(n); blk=2048
    for i in range(0,n-blk,blk//2):
        p=i/n; fc=f0*(f1/f0)**p; seg=x[i:i+blk]*np.hanning(blk)
        sos=sg.butter(2,min(fc,20000),'high',fs=SR,output='sos'); out[i:i+blk]+=sg.sosfilt(sos,seg)
    out*=(np.linspace(0,1,n)**2.2)
    f=250*(2400/250)**(np.linspace(0,1,n)); ph=2*np.pi*np.cumsum(f)/SR
    out=out/np.abs(out).max()*0.8+0.35*np.sin(ph)*np.linspace(0,1,n)**1.8
    return out*a
def impact(a=1.0):
    n=int(SR*1.6); t=np.arange(n)/SR
    s=np.sin(2*np.pi*np.cumsum(38+110*np.exp(-t*20))/SR)*np.exp(-t*3.2)
    s+=0.5*hp(rng.standard_normal(n),3000)*np.exp(-t*3.0)
    return s*a
def whoosh(dur=0.32,a=1.0):
    n=int(SR*dur); x=rng.standard_normal(n); out=np.zeros(n); blk=1024
    for i in range(0,n-blk,blk//2):
        p=i/n; c=500*(9000/500)**p; seg=x[i:i+blk]*np.hanning(blk)
        out[i:i+blk]+=bp(seg,c*0.7,min(c*1.5,20000))
    return out/np.abs(out).max()*a*np.sin(np.pi*np.linspace(0,1,n))**1.3
def blip(f,a=1.0):
    t=np.arange(int(SR*0.09))/SR
    return (np.sin(2*np.pi*f*t)+0.3*np.sin(4*np.pi*f*t))*np.exp(-t*35)*a
def bell(f,dur=1.8,a=1.0):
    t=np.arange(int(SR*dur))/SR
    s=sum(g*np.sin(2*np.pi*f*p*t)*np.exp(-d*t) for p,g,d in ((1,1,2.2),(2.0,.4,4),(3.0,.25,6),(4.2,.12,9)))
    return s*a*np.minimum(1,t/0.002)

CH={'D':[50,54,57,61,64],'Bm':[47,50,54,57,61],'G':[43,47,50,54,57,61],'A':[45,49,52,57,59]}
bars=['D','Bm','G','A','D','Bm','G','A','D','Bm','G','A','D','G','D']
ARP=[0,2,4,2,1,3,5,3, 0,2,4,6,5,3,4,2]
def ladder(ch): return [m+12 for m in ch]+[m+24 for m in ch[:3]]
KICK_BARS={2,3,4,5,7,8,9,10,11,12}
for b in range(15):
    t0=b*BAR; ch=CH[bars[b]]; lad=ladder(ch); root=ch[0]
    # pad: whole bar
    full = b>=2
    padg=0.30 if b<2 else (0.22 if b!=6 else 0.34)
    for m in (ch if len(ch)<=5 else ch[:5]):
        put('m',pad_note(mid(m),BAR+0.35,padg*(0.55 if b==13 else 1.0)),t0,(m%7-3)*0.18)
    if b==13:
        for m in (ch[2],ch[3],ch[4]): put('m',pad_note(mid(m+12),BAR+0.35,0.12),t0,0.0)
    # arp (16ths) from bar 1 on; 8ths in bar 0 and bar 13 (combo)
    step = S8 if b in (0,13) else S16
    n_steps=int(BAR/step)
    if b>=0:
        for k in range(n_steps):
            if b==0 and k%2==1: continue
            idx=ARP[(k if step==S16 else k*2)%16]
            m=lad[idx%len(lad)]
            acc=1.0 if (k%4==0) else (0.75 if k%2==0 else 0.55)
            put('m',pluck(mid(m),0.3,0.42*acc),t0+k*step,(-0.45 if k%2 else 0.45))
            put('w',pluck(mid(m),0.3,0.42*acc*0.3),t0+k*step+0.375,(0.5 if k%2 else -0.5),1.0)  # dotted-8th echo
    # drums
    if b in KICK_BARS:
        for k in range(4): put('d',kick(1.0 if k==0 else 0.9),t0+k*B,0,1.0)
        for k in (1,3): put('d',clap(0.8),t0+k*B,0,1.0); put('w',clap(0.5),t0+k*B,0.1,0.5)
        for k in range(8): put('d',hat(True,0.30),t0+k*B+0.25,0.3,1.0)       # off-beat open hats
        for k in range(16): put('d',hat(False,(0.16 if k%2==0 else 0.09)),t0+k*S16,-0.25,1.0)
        # offbeat bass (the "and")
        for k in range(4): put('m',bass(mid(root-24+12*0),0.24,0.85),t0+k*B+0.25,0,1.0)
        put('m',bass(mid(root-24),0.30,0.9),t0,0,1.0)
    if b==6:    # break: no kick, light hats, a riser and a snare roll into the next drop
        for k in range(8): put('d',hat(False,0.10),t0+k*S8,0.2,1.0)
        for k in range(8): put('d',snare(0.25+0.08*k),t0+1.0+k*S8*1.0*0.5*2/2 if False else t0+1.0+k*0.125,0,1.0)
    if b in (7,8):
        for k in range(16): put('d',click(0.30),t0+k*S8*0.5*1.0 if False else t0+k*0.125,(0.4 if k%2 else -0.4),1.0) if b==7 and False else None
    if b==13:
        for k in range(8): put('d',hat(False,0.10),t0+k*S8,0.2,1.0)
        put('d',kick(0.8),t0+BAR-B,0,1.0)
# flurry cuts (bars 7-8: 16 photo cuts at 0.25 s): camera-shutter clicks as accents on the cuts
for k in range(16): put('d',click(0.42 if k%4==0 else 0.28),14.0+k*S8,(0.3 if k%2 else -0.3),1.0)
# whooshes into whip cuts (second photo of each corner and of the duvet scene)
for tcut in (5.0,7.0,9.0,11.0,13.0): put('d',whoosh(0.36,0.55),tcut-0.30,0,1.0)
# risers + impacts at section starts
put('d',riser(2.0,0.45,300,6500),2.0,0,1.0)      # bar 1 -> drop 1 at 4.0
put('d',impact(0.95),0.0,0,1.0)                  # title slam
put('d',impact(1.0),4.0,0,1.0); put('d',impact(0.85),14.0,0,1.0)   # drop 1, flurry
put('d',riser(1.6,0.5,400,7000),10.4,0,1.0)      # bar 5 end -> break
put('d',riser(2.0,0.55,400,8000),12.0,0,1.0)     # duvet break -> flurry drop
put('d',riser(1.0,0.45,500,8000),17.0,0,1.0)     # end of flurry -> prices
for i,tb in enumerate((18.0,20.0,22.0,24.0)): put('d',impact(0.8 if i else 1.0),tb,0,1.0)
put('d',riser(1.8,0.5,300,7500),24.2,0,1.0)      # build into the combo
put('d',impact(0.9),26.0,0,1.0)                  # combo
put('d',riser(1.9,0.55,300,9000),26.1,0,1.0)
put('d',impact(1.15),28.0,0,1.0); put('d',kick(1.1),28.0,0,1.0)   # end card
# counting blips on every price number (0.18 s .. 0.78 s of each price scene)
for tb in (18.0,20.0,22.0,24.0,26.0):
    for j in range(8): put('d',blip(mid(74+j*2),0.38),tb+0.18+j*0.075,0.2,1.0)
    put('d',blip(mid(93),0.55),tb+0.82,0,1.0)
# end: sparkle bell arpeggio + final chord
for j,m in enumerate((86,90,93,98,102)): put('w',bell(mid(m),2.0,0.35),28.0+j*0.12,(-0.5+0.25*j),1.0)
for m in CH['D']: put('m',pad_note(mid(m+12),2.8,0.3),28.0,0,1.0)
# reverb on 'w'
irn=int(SR*1.6); tt=np.arange(irn)/SR
irL=lp(rng.standard_normal(irn)*np.exp(-tt/0.42),6500); irR=lp(rng.standard_normal(irn)*np.exp(-tt/0.42),6500)
irL/=np.sqrt((irL**2).sum()); irR/=np.sqrt((irR**2).sum())
rvL=sg.fftconvolve(wL,irL)[:N]; rvR=sg.fftconvolve(wR,irR)[:N]
# sidechain duck on the music bus + reverb: each kick pulls it down
duck=np.ones(N); kt=[b*BAR+k*B for b in KICK_BARS for k in range(4)]+[28.0]
for tk in kt:
    i=int(tk*SR); n2=int(SR*0.30)
    if i+n2<N: duck[i:i+n2]*= 1-0.72*np.exp(-np.arange(n2)/SR*13)
L=dL+(mL+wL*0.8)*duck+rvL*0.35*duck; R=dR+(mR+wR*0.8)*duck+rvR*0.35*duck
# bring the music down during the break (bar 6) except the pad; a filter-sweep feel via level
L=hp(L,30); R=hp(R,30)
M=np.tanh(np.stack([L,R],1)*1.1)[:int(SR*DUR)]
fo=int(SR*1.2); M[-fo:]*=np.linspace(1,0,fo)[:,None]**1.4
fi=int(SR*0.01); M[:fi]*=np.linspace(0,1,fi)[:,None]
M=M/np.abs(M).max()*0.89
with wave.open('/tmp/vid/audio2.wav','wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((M*32767).astype('<i2').tobytes())
print('rms dBFS',20*np.log10(np.sqrt((M**2).mean())),'peak',np.abs(M).max())
