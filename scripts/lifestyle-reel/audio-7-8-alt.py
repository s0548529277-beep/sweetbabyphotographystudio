# Original soundtrack for the lifestyle-studio reel. 7/8 (3+2+2), 105 BPM -> one bar = 2.0 s, one eighth E = 2/7 s.
# Kalimba-like bells, sub bass, camera-shutter percussion, reversed swells, pitch dives, formant "ah" pad, vinyl crackle, heartbeat.
import numpy as np, scipy.signal as sg, wave, sys
SR=44100; DUR=30.0
N=int(SR*(DUR+2.0)); E=2/7
rng=np.random.default_rng(11)
dryL=np.zeros(N); dryR=np.zeros(N); wetL=np.zeros(N); wetR=np.zeros(N)
def mid(m): return 440.0*2**((m-69)/12)
def put(bus, sig, t0, pan=0.0, g=1.0):
    i=int(round(t0*SR))
    if i<0 or i>=N: return
    n=min(len(sig),N-i)
    a=(pan+1)*np.pi/4
    L,R=(dryL,dryR) if bus=='d' else (wetL,wetR)
    L[i:i+n]+=sig[:n]*np.cos(a)*g; R[i:i+n]+=sig[:n]*np.sin(a)*g
def env(n,att=0.003,rel=0.0):
    e=np.ones(n); a=int(att*SR)
    if a>0: e[:a]=np.linspace(0,1,a)
    r=int(rel*SR)
    if r>0: e[-r:]*=np.linspace(1,0,r)
    return e
def wow(t): return 1+0.0035*np.sin(2*np.pi*0.55*t)+0.0015*np.sin(2*np.pi*3.1*t)
def bell(f,dur=1.4,amp=1.0,t0=0.0):
    t=np.arange(int(SR*dur))/SR; f=f*wow(t0)
    parts=[(1.0,1.0,2.6),(2.0,0.32,5.5),(2.76,0.22,8.0),(5.4,0.10,15.0),(8.9,0.04,28.0)]
    s=sum(a*np.sin(2*np.pi*f*p*t)*np.exp(-d*t) for p,a,d in parts)
    s+=0.12*rng.standard_normal(len(t))*np.exp(-t*220)   # thumb noise at the attack
    return s*env(len(t),0.0015)*amp
def bass(f,dur=0.55,amp=1.0):
    t=np.arange(int(SR*dur))/SR
    fr=f*(1+0.06*np.exp(-t*40))
    ph=2*np.pi*np.cumsum(fr)/SR
    s=(np.sin(ph)+0.28*np.sin(2*ph))*np.exp(-t*4.2)
    return s*env(len(t),0.004,0.03)*amp
def kick(amp=1.0,dur=0.32):
    t=np.arange(int(SR*dur))/SR
    f=42+105*np.exp(-t*38); ph=2*np.pi*np.cumsum(f)/SR
    s=np.sin(ph)*np.exp(-t*11)
    s+=0.25*rng.standard_normal(len(t))*np.exp(-t*400)
    return s*amp
def click(amp=1.0,soft=1.0):
    # camera shutter: two mechanical clicks ~38 ms apart
    out=np.zeros(int(SR*0.12))
    def one(t0,fc,a,d):
        n=int(SR*0.03); x=rng.standard_normal(n)*np.exp(-np.arange(n)/SR*d)
        sos=sg.butter(2,[fc*0.6,min(fc*1.6,18000)],btype='band',fs=SR,output='sos'); x=sg.sosfilt(sos,x)
        tt=np.arange(n)/SR; x+=0.5*np.sin(2*np.pi*fc*0.45*tt)*np.exp(-tt*320)
        i=int(t0*SR); out[i:i+n]+=x*a
    one(0.0,3600,1.0*amp,380); one(0.038,2300,0.7*amp*soft,300)
    return out
def swell(chord,dur=2.0,amp=1.0):
    n=int(SR*(dur+1.5)); s=np.zeros(n)
    for m in chord:
        b=bell(mid(m),dur+1.5,1.0,0)
        s[:len(b)]+=b[:n]
    s=s[::-1][:int(SR*dur)]  # reversed: grows toward the hit
    s*= (np.linspace(0,1,len(s))**1.6)
    return s*amp/len(chord)*2.2
def dive(f0,dur=0.9,amp=1.0):
    t=np.arange(int(SR*dur))/SR
    f=f0*np.exp(-t*3.6); ph=2*np.pi*np.cumsum(f)/SR
    vib=1+0.01*np.sin(2*np.pi*5*t)
    s=(np.sin(ph*vib)+0.4*np.sin(2*ph)+0.2*np.sin(3*ph))*np.exp(-t*2.2)
    return s*env(len(t),0.01,0.2)*amp
def vowel_pad(chord,dur,amp=1.0,v0=0,v1=1):
    n=int(SR*dur); t=np.arange(n)/SR; src=np.zeros(n)
    for m in chord:
        for det in (-0.07,0.0,0.07):
            f=mid(m)*2**(det/12)
            src+=sg.sawtooth(2*np.pi*f*t+rng.uniform(0,6))
    src/=len(chord)*3
    F={'ah':[(800,90),(1150,110),(2900,170)],'oh':[(450,70),(800,90),(2830,170)]}
    outs=[]
    for k,(fc,bw) in enumerate(zip(*[ [x[i] for x in F['ah']] for i in (0,1)])):
        pass
    res=np.zeros(n)
    for j in range(3):
        a=F['ah'][j]; o=F['oh'][j]
        for (fc,bw),w in ((a,1-0.5),(o,0.5)):
            sos=sg.butter(2,[max(60,fc-bw),fc+bw],btype='band',fs=SR,output='sos')
            res+=sg.sosfilt(sos,src)*w*(1.0 if j==0 else 0.6)
    e=np.minimum(1,t/0.9)*np.minimum(1,(dur-t)/0.9)
    return res*e*amp*4.0
def heartbeat(amp=1.0):
    out=np.zeros(int(SR*0.5))
    for t0,a in ((0.0,1.0),(0.19,0.7)):
        n=int(SR*0.2); tt=np.arange(n)/SR
        x=np.sin(2*np.pi*(62-30*tt)*tt)*np.exp(-tt*22)
        i=int(t0*SR); out[i:i+n]+=x*a*amp
    return out

CH={ 'Dm9':[50,53,57,60,64], 'Bbm7s':[46,50,53,57,64], 'Cm9':[48,52,55,59,62], 'Gm9':[43,46,50,53,57], 'Bbm':[46,50,53,57,60]}
CH={'Dm9':[50,53,57,60,64],'BbM':[46,50,53,57,64],'CM9':[48,52,55,59,62],'Gm9':[43,46,50,53,57],'BbM7':[46,50,53,57,62]}
bars=['Dm9','Dm9','BbM','CM9','Dm9','Gm9','BbM7','Dm9','CM9','Dm9','BbM7','CM9','Dm9','Gm9','Dm9']
ARP=[0,2,4,1,3,5,2]
def bell_ladder(ch):
    return [m for m in ch]+[m+12 for m in ch]+[m+24 for m in ch[:2]]
# which layers at which bar
def layers(b):
    return dict(
        bells = True,
        bellfull = b>=2,
        kick = b in (2,3,4,5,6,7,8,9,10,11,12) ,
        bass = b>=2 and b!=13,
        shutter = b in (7,8) or b in (9,10,11,12),
        tick = b in (4,5,6,7,8,9,10,11,12),
        pad = b in (9,10,11,12,13,14),
        heart = b in (0,14),
    )
for b in range(15):
    L=layers(b); t0=b*2.0; ch=CH[bars[b]]; lad=bell_ladder(ch)
    root=mid(ch[0]-12)
    # bells: 7/8 arpeggio
    for k in range(7):
        te=t0+k*E
        if not L['bellfull'] and k not in (0,3,5): continue
        m=lad[(ARP[k]+ (b%2)*1)%len(lad)] + (12 if k in (4,6) and L['bellfull'] else 0)
        acc=1.0 if k in (0,3,5) else 0.55
        put('w',bell(mid(m),1.5 if acc>0.9 else 0.9,acc*0.55,te),te,pan=(-0.5 if k%2 else 0.5),g=1.0)
    # bass on 3+2+2
    if L['bass']:
        for k in (0,3,5):
            te=t0+k*E; put('d',bass(root*(1 if k!=5 else 1.5),0.55,0.8),te,0,1.0)
    if L['kick']:
        for k in (0,3):
            te=t0+k*E; put('d',kick(0.95 if k==0 else 0.7),te,0,1.0)
    if L['tick']:
        for k in range(7):
            te=t0+k*E
            if k==5: continue
            put('d',click(0.14,0.6),te,(-0.3 if k%2 else 0.3),1.0)
    if L['shutter']:
        for k in (5,):
            te=t0+k*E; put('d',click(0.55,1.0),te,0.0,1.0)
        if b in (7,8):
            for k in range(7):
                te=t0+k*E+E*0.5; put('d',click(0.22,0.5),te,(0.4 if k%2 else -0.4),1.0)
    if L['pad']:
        dur=2.0 if b%1==0 else 2.0
        put('w',vowel_pad(ch[:4] if b!=14 else ch,2.1,0.55),t0,0,1.0)
    if L['heart']:
        put('d',heartbeat(0.9),t0+(0.0 if b==0 else 0.0),0,1.0)
        if b==0: put('d',heartbeat(0.9),t0+E*3.5,0,0.8)
# reversed swells into section starts, dives at tape-stop moments
for bar_start,chord_i in ((2,'BbM'),(6,'BbM7'),(9,'Dm9'),(13,'Gm9'),(14,'Dm9')):
    t=bar_start*2.0
    sw=swell(CH[chord_i],1.7,0.9); put('w',sw,t-1.7,0,1.0)
# tape-stop dive before prices (end of flurry), and a small one before the combo
put('w',dive(mid(69),1.0,0.5),18.0-0.9,0,1.0)
put('w',dive(mid(65),0.8,0.35),26.0-0.7,0,1.0)
# opening hit: low boom + big bell chord at 0.3 s, final chord at end card
put('d',kick(1.2,0.45),0.0,0,1.0)
for m in CH['Dm9']: put('w',bell(mid(m+12),3.0,0.4,0.28),0.28,(m%5-2)*0.3,1.0)
for m in CH['Dm9']+[74]: put('w',bell(mid(m+12),4.0,0.4,28.0),28.0-0.0,(m%5-2)*0.3,1.0)
# vinyl crackle + tape hiss bed
n=N; bed=np.zeros(n)
pos=np.cumsum(rng.exponential(SR/9,size=int(n/(SR/9)*1.2)).astype(int)); pos=pos[pos<n-200]
for p in pos:
    ln=int(rng.uniform(5,60)); bed[p:p+ln]+=rng.standard_normal(ln)*np.exp(-np.arange(ln)/ (ln/3))*rng.uniform(0.02,0.09)
bed+=0.0025*rng.standard_normal(n)
sos=sg.butter(2,7500,btype='low',fs=SR,output='sos'); bed=sg.sosfilt(sos,bed)
dryL+=bed*0.7; dryR+=np.roll(bed,37)*0.7
# reverb on the wet bus
irn=int(SR*1.9); tt=np.arange(irn)/SR
irL=rng.standard_normal(irn)*np.exp(-tt/0.55); irR=rng.standard_normal(irn)*np.exp(-tt/0.55)
sos=sg.butter(2,5500,btype='low',fs=SR,output='sos'); irL=sg.sosfilt(sos,irL); irR=sg.sosfilt(sos,irR)
irL/=np.sqrt((irL**2).sum()); irR/=np.sqrt((irR**2).sum())
revL=sg.fftconvolve(wetL,irL)[:N]; revR=sg.fftconvolve(wetR,irR)[:N]
L=dryL+wetL*0.80+revL*0.45; R=dryR+wetR*0.80+revR*0.45
# duck the wet bus a little on every kick (cheap sidechain feel)
duck=np.ones(N)
for b in range(2,13):
    for k in (0,3):
        i=int((b*2.0+k*E)*SR); n2=int(SR*0.18)
        if i+n2<N: duck[i:i+n2]*=1-0.35*np.exp(-np.arange(n2)/SR*18)
L*=duck; R*=duck
# master: high-pass, gentle tanh, fade in/out, trim to 30 s
sos=sg.butter(2,28,btype='high',fs=SR,output='sos'); L=sg.sosfilt(sos,L); R=sg.sosfilt(sos,R)
M=np.tanh(np.stack([L,R],1)*1.25)
M=M[:int(SR*DUR)]
fo=int(SR*0.9); M[-fo:]*=np.linspace(1,0,fo)[:,None]**1.5
fi=int(SR*0.01); M[:fi]*=np.linspace(0,1,fi)[:,None]
pk=np.abs(M).max(); M=M/pk*0.89
pcm=(M*32767).astype('<i2')
with wave.open('/tmp/vid/audio.wav','wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
rms=np.sqrt((M**2).mean()); print('peak',np.abs(M).max(),'rms dBFS',20*np.log10(rms),'dur',len(M)/SR)
