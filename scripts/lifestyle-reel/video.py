# Lifestyle-studio reel 1080x1920, 30 s, 30 fps. Cut grid = the 7/8 grid of the soundtrack: one eighth E = 2/7 s.
import cv2, numpy as np, math, os, sys, subprocess, random
from PIL import Image, ImageDraw, ImageFont, ImageFilter
W,H,FPS=1080,int(os.environ.get('VH','1920')),30
F45=(H==1350)
E=0.25
PH='/home/claude/sweetbabyphotographystudio/public/lifestyle/photos/'
REPO='/home/claude/sweetbabyphotographystudio/'
FB='/tmp/vid/TelAviv-Bold.ttf'; FR='/tmp/vid/TelAviv-Regular.ttf'; FL='/tmp/vid/TelAviv-Light.ttf'
# palette (RGB for PIL; converted to BGR when blitted)
CREAM=(245,239,232); SAND=(237,224,214); INK=(62,48,41); CLAY=(156,111,94); FOREST=(45,61,43); SAGE=(168,196,162); WHITE=(255,255,255)
def bgr(c): return (c[2],c[1],c[0])
def ease_out(x): x=min(1,max(0,x)); return 1-(1-x)**3
def ease_io(x): x=min(1,max(0,x)); return x*x*(3-2*x)
def back(x,s=1.7): x=min(1,max(0,x)); return 1+(s+1)*(x-1)**3+s*(x-1)**2
def clamp01(x): return min(1,max(0,x))

_img={}
def P(name):
    if name not in _img:
        p=name if name.startswith('/') else PH+name
        im=cv2.imread(p,cv2.IMREAD_COLOR)
        if im is None: raise SystemExit('missing '+p)
        _img[name]=im
    return _img[name]

def view(img,zoom=1.0,cx=.5,cy=.5,dx=0,dy=0,rot=0.0,size=(W,H),reflect=True):
    h,w=img.shape[:2]; Wd,Hd=size
    s=max(Wd/w,Hd/h)*zoom
    tx=Wd/2-cx*w*s; ty=Hd/2-cy*h*s
    tx=min(0,max(Wd-w*s,tx)); ty=min(0,max(Hd-h*s,ty))
    M=np.array([[s,0,tx+dx],[0,s,ty+dy]],np.float32)
    if rot:
        R=cv2.getRotationMatrix2D((Wd/2,Hd/2),rot,1.0)
        M=(np.vstack([R,[0,0,1]])@np.vstack([M,[0,0,1]]))[:2]
    return cv2.warpAffine(img,M,size,flags=cv2.INTER_LINEAR,borderMode=cv2.BORDER_REFLECT if reflect else cv2.BORDER_CONSTANT)

_blur={}
def blurred(name,sigma_small=7,dark=None):
    k=(name,sigma_small)
    if k not in _blur:
        im=P(name); h,w=im.shape[:2]
        small=cv2.resize(view(im,1.0),(108,192),interpolation=cv2.INTER_AREA)
        small=cv2.GaussianBlur(small,(0,0),sigma_small)
        _blur[k]=cv2.resize(small,(W,H),interpolation=cv2.INTER_CUBIC)
    return _blur[k].copy()

# ---------- text sprites (RGBA, BGR order), cached
_spr={}
def txt(s,size,color=WHITE,font=FB,rtl=True,shadow=0.0,max_w=None,stroke=0,pad=26,line_gap=1.08):
    key=(s,size,color,font,rtl,shadow,max_w,stroke)
    if key in _spr: return _spr[key]
    sz=size
    while True:
        f=ImageFont.truetype(font,sz,layout_engine=ImageFont.Layout.RAQM)
        lines=s.split('\n')
        kw=dict(direction='rtl',language='he') if rtl else dict(direction='ltr')
        boxes=[f.getbbox(l,stroke_width=stroke,**kw) for l in lines]
        wmax=max(b[2]-b[0] for b in boxes)
        if max_w is None or wmax<=max_w or sz<20: break
        sz=int(sz*0.94)
    asc=f.getmetrics()
    lh=int(sz*line_gap*1.12)
    Wp=wmax+2*pad; Hp=lh*len(lines)+2*pad
    lay=Image.new('RGBA',(Wp,Hp),(0,0,0,0)); d=ImageDraw.Draw(lay)
    for i,(l,b) in enumerate(zip(lines,boxes)):
        lw=b[2]-b[0]
        x=pad+(wmax-lw)//2-b[0]; y=pad+i*lh-b[1]+int(sz*0.12)
        d.text((x,y),l,font=f,fill=color+(255,),stroke_width=stroke,stroke_fill=color+(255,),**kw)
    if shadow>0:
        sh=Image.new('RGBA',(Wp,Hp),(0,0,0,0))
        alpha=lay.split()[3].point(lambda v:int(v*shadow))
        blackl=Image.new('RGBA',(Wp,Hp),(20,12,8,255)); blackl.putalpha(alpha)
        blackl=blackl.filter(ImageFilter.GaussianBlur(max(6,size//14)))
        sh.alpha_composite(blackl,(0,int(size*0.05)))
        sh.alpha_composite(lay); lay=sh
    a=np.array(lay)[:,:,[2,1,0,3]]
    _spr[key]=a
    return a

def blit(frame,spr,cx,cy,scale=1.0,alpha=1.0,rot=0.0,reveal=1.0,rev_from='right'):
    if alpha<=0.003 or scale<=0.01: return
    h,w=spr.shape[:2]
    if reveal<1:
        spr=spr.copy(); keep=int(w*max(0,reveal))
        if keep<=0: return
        if rev_from=='right': spr[:,:w-keep,3]=0
        else: spr[:,keep:,3]=0
    M=cv2.getRotationMatrix2D((w/2,h/2),-rot,scale)
    M[0,2]+=cx-w/2; M[1,2]+=cy-h/2
    corners=np.array([[0,0,1],[w,0,1],[w,h,1],[0,h,1]],np.float32)@M.T
    x0,y0=np.floor(corners.min(0)).astype(int); x1,y1=np.ceil(corners.max(0)).astype(int)
    x0=max(0,x0-1); y0=max(0,y0-1); x1=min(W,x1+1); y1=min(H,y1+1)
    if x1<=x0 or y1<=y0: return
    M2=M.copy(); M2[0,2]-=x0; M2[1,2]-=y0
    wp=cv2.warpAffine(spr,M2,(x1-x0,y1-y0),flags=cv2.INTER_LINEAR,borderMode=cv2.BORDER_CONSTANT,borderValue=(0,0,0,0))
    a=(wp[:,:,3:4].astype(np.float32)/255.0)*alpha
    roi=frame[y0:y1,x0:x1].astype(np.float32)
    frame[y0:y1,x0:x1]=np.clip(roi*(1-a)+wp[:,:,:3].astype(np.float32)*a,0,255).astype(np.uint8)

def fill(frame,color,alpha):
    if alpha<=0: return frame
    c=np.array(bgr(color),np.float32)
    return np.clip(frame.astype(np.float32)*(1-alpha)+c*alpha,0,255).astype(np.uint8)

def rect_alpha(frame,x0,y0,x1,y1,color,alpha=1.0,r=0):
    x0,y0,x1,y1=[int(v) for v in (x0,y0,x1,y1)]
    x0=max(0,x0);y0=max(0,y0);x1=min(W,x1);y1=min(H,y1)
    if x1<=x0 or y1<=y0: return
    m=np.zeros((y1-y0,x1-x0),np.uint8)
    if r>0:
        cv2.rectangle(m,(r,0),(x1-x0-1-r,y1-y0-1),255,-1); cv2.rectangle(m,(0,r),(x1-x0-1,y1-y0-1-r),255,-1)
        for (cx,cy) in ((r,r),(x1-x0-1-r,r),(r,y1-y0-1-r),(x1-x0-1-r,y1-y0-1-r)): cv2.circle(m,(cx,cy),r,255,-1,cv2.LINE_AA)
    else: m[:]=255
    a=(m.astype(np.float32)/255*alpha)[:,:,None]
    roi=frame[y0:y1,x0:x1].astype(np.float32)
    frame[y0:y1,x0:x1]=np.clip(roi*(1-a)+np.array(bgr(color),np.float32)*a,0,255).astype(np.uint8)

# ---------- precomputed maps
yy,xx=np.mgrid[0:H,0:W].astype(np.float32)
_vig=1-0.30*np.clip(((xx-W/2)/(W/2))**2+((yy-H/2)/(H/2))**2-0.35,0,1)
VIG=np.dstack([_vig]*3).astype(np.float32)
def grad_map(top=0.0,bot=0.0,topspan=0.35,botspan=0.5):
    t=np.clip(1-yy/(H*topspan),0,1)**1.4*top
    b=np.clip((yy-H*(1-botspan))/(H*botspan),0,1)**1.4*bot
    m=1-np.clip(t+b,0,0.9)
    return np.dstack([m]*3)
GRAD_TB=grad_map(0.22,0.62)
GRAD_B=grad_map(0.0,0.7,0.1,0.55)
def shade(frame,m): return np.clip(frame.astype(np.float32)*m,0,255).astype(np.uint8)
rng=np.random.default_rng(5)
NOISE=[cv2.GaussianBlur(rng.normal(128,40,(H//2,W//2)).astype(np.float32),(0,0),0.7) for _ in range(4)]
NOISE=[cv2.resize(n,(W,H),interpolation=cv2.INTER_LINEAR) for n in NOISE]
NOISE=[np.dstack([np.clip(n,0,255)]*3).astype(np.uint8) for n in NOISE]

def flash(frame,a,color=WHITE):
    return fill(frame,color,min(1,a))
def rgb_split(frame,d):
    d=int(d)
    if d<=0: return frame
    out=frame.copy()
    out[:,:,0]=np.roll(frame[:,:,0],d,axis=1); out[:,:,2]=np.roll(frame[:,:,2],-d,axis=1)
    return out
def slice_glitch(frame,seed,n=9,mx=70):
    r=random.Random(seed); out=frame.copy()
    for _ in range(n):
        y=r.randint(0,H-60); h=r.randint(14,110); s=r.randint(-mx,mx)
        out[y:y+h]=np.roll(frame[y:y+h],s,axis=1)
    return out
def motion_blur(frame,k):
    k=int(k)
    if k<3: return frame
    ker=np.zeros((1,k),np.float32); ker[0,:]=1.0/k
    return cv2.filter2D(frame,-1,ker)

# ---------- timeline helpers
def Et(k): return k*E
HITS=[0.0]+[Et(k) for k in (8,16,20,24,28,32,36,40,44,48,52,56)]+[Et(56+i) for i in range(1,16)]+[Et(k) for k in (72,80,88,96,104,112)]
def hit_amount(t,tau=0.11):
    a=0.0
    for h in HITS:
        if t>=h: a=max(a,math.exp(-(t-h)/tau))
    return a
def last_hit(t):
    lh=None
    for h in HITS:
        if t>=h: lh=h
    return lh

LY=(dict(dots=150,numx=W-110,numy=260,namey=1470,names=230,tagy=1765,tags=56,flt=1500,flz=300,flc=(W-120,230))
    if not F45 else dict(dots=110,numx=W-175,numy=300,namey=1000,names=195,tagy=1235,tags=50,flt=1020,flz=250,flc=(W-175,300)))
# ---------- scenes
FLURRY=['boho-09-overhead-newborn.jpg','details-1.jpg','piano-09-baby-on-rug.jpg','boho-08-twirl.jpg','piano-01-family-newborn-white-wall.jpg',
        'boho-02-toddler-binoculars.jpg','piano-06-overhead-three-kids.jpg','boho-12-portrait.jpg','duvet-04-face-to-face.jpg','boho-06-baby-rattan-chair.jpg',
        'family-shoulders.jpg','boho-17-overhead-binoculars.jpg','piano-03-overhead-white-wall.jpg','pouf-baby.jpg','sofa-07-girl-crawling.jpg','boho-03-sister-baby-chair.jpg']
FOCUS={'duvet-04-face-to-face.jpg':(0.42,0.5),'piano-09-baby-on-rug.jpg':(0.60,0.5),'boho-09-overhead-newborn.jpg':(0.35,0.45),
       'piano-06-overhead-three-kids.jpg':(0.38,0.5),'piano-03-overhead-white-wall.jpg':(0.45,0.5),'boho-17-overhead-binoculars.jpg':(0.5,0.5),
       'details-1.jpg':(0.5,0.5),'piano-01-family-newborn-white-wall.jpg':(0.5,0.45),'family-shoulders.jpg':(0.5,0.4),'boho-12-portrait.jpg':(0.5,0.38),
       'boho-02-toddler-binoculars.jpg':(0.5,0.45),'boho-06-baby-rattan-chair.jpg':(0.5,0.55),'piano-12-toddler-keys-curtain.jpg':(0.5,0.55),
       'piano-08-baby-curtain-blue.jpg':(0.5,0.5),'sofa-01-girl-upside-down.jpg':(0.5,0.5),'sofa-03-mother-baby-curtain.jpg':(0.5,0.5),
       'curtain-1.jpg':(0.5,0.5),'curtain-2.jpg':(0.5,0.5),'boho-07-girl-reaching-shelf.jpg':(0.5,0.5),'boho-08-twirl.jpg':(0.5,0.5),
       'duvet-01-sister-holding-newborn.jpg':(0.5,0.5),'duvet-03-sleeping-overhead.jpg':(0.5,0.5),'piano-11-toddler-leg-raised-curtain.jpg':(0.5,0.5),
       'piano-02-kids-newborn-white-wall.jpg':(0.5,0.5),'bed-siblings.jpg':(0.5,0.5)}
def foc(n): return FOCUS.get(n,(0.5,0.5))

def photo(name,lt,dur,zoom0=1.0,zoom1=1.12,drift=(0,0),punch=0.0,dx=0,dy=0,rot=0.0):
    p=clamp01(lt/dur); cx,cy=foc(name)
    z=zoom0+(zoom1-zoom0)*ease_io(p)+punch
    return view(P(name),z,cx+drift[0]*p,cy+drift[1]*p,dx,dy,rot)

def dots(frame,idx,n=5,y=150,cx=W/2):
    for i in range(n):
        x=cx+(i-(n-1)/2)*52
        on=(i==idx)
        cv2.circle(frame,(int(x),y),11 if on else 7,bgr(CREAM),-1 if on else 2,cv2.LINE_AA)

def S_hook(t):
    lt=t
    second=t>=Et(8)
    if not second: name,l0,d='piano-08-baby-curtain-blue.jpg',0,Et(8)
    else: name,l0,d='piano-11-toddler-leg-raised-curtain.jpg',Et(8),Et(8)
    pu=0.09*hit_amount(t,0.12)
    f=photo(name,lt-l0,d,1.02,1.14,(0.0,-0.04),punch=pu,rot=(1.2*math.sin(lt*3.0)*hit_amount(t,0.18)))
    f=shade(f,GRAD_TB)
    w1=txt('סטודיו',330,CREAM,FB,shadow=0.55,max_w=980)
    w2=txt('לייפסטייל',270,SAND,FB,shadow=0.55,max_w=1000)
    sub=txt('באור טבעי  ·  להשכרה',74,SAND,FR,shadow=0.5,max_w=900)
    if F45:
        if not second: y1,y2,ys,yl=760,1020,1170,1225; t0=0.0
        else: y1,y2,ys,yl=520,780,930,985; t0=Et(8)
    else:
        if not second: y1,y2,ys,yl=1170,1450,1640,1700; t0=0.0
        else: y1,y2,ys,yl=300,580,760,820; t0=Et(8)
    for spr,tt0,y,sg in ((w1,t0+0.05,y1,-4),(w2,t0+0.05+Et(1.5),y2,4)):
        p=clamp01((t-tt0)/0.34)
        if p>0:
            s_=1+0.9*(1-ease_out(p))
            blit(f,spr,W/2,y+(1-ease_out(p))*40,s_,ease_out(clamp01(p*2.5)),rot=(1-p)*sg)
    p=clamp01((t-(t0+Et(4)))/0.5)
    blit(f,sub,W/2,ys,1.0,ease_out(p),reveal=ease_out(p))
    if p>0: rect_alpha(f,W/2-170*ease_out(p),yl,W/2+170*ease_out(p),yl+4,CREAM,0.9)
    if t>Et(10):
        p2=clamp01((t-Et(10))/0.4); tag=txt('חדש באתר',58,INK,FB,shadow=0,pad=14)
        ty=1190 if F45 else 1560
        rect_alpha(f,W-420,ty,W-70,ty+96,SAND,0.95*ease_out(p2),r=48)
        blit(f,tag,W-245,ty+50,1.0,ease_out(p2))
    return f

CORNERS=[
 ('piano',['piano-12-toddler-keys-curtain.jpg','piano-02-kids-newborn-white-wall.jpg'],'הפסנתר\nהלבן','פסנתר לבן על שטיח כחול-אפור',16,20,24),
 ('sofa',['sofa-01-girl-upside-down.jpg','sofa-03-mother-baby-curtain.jpg'],'פינת\nהספה','ספה קרם עגולה, קיר אפרפר',24,28,32),
 ('window',['curtain-1.jpg','curtain-2.jpg'],'חלון\nהאור','וילון שקוף גבוה ואור רך',32,36,40),
 ('balcony',['boho-07-girl-reaching-shelf.jpg','boho-08-twirl.jpg'],'המרפסת\nבוהו שיק','ראטן, במבוק ודקלים על ריצוף עץ',40,44,48),
]
def S_corner(t,ci):
    key,ph,name,tag,e0,e1,e2=CORNERS[ci]
    t0,t1,t2=Et(e0),Et(e1),Et(e2)
    first=t<t1
    nm=ph[0] if first else ph[1]
    ls=(t-t0) if first else (t-t1); ld=(t1-t0) if first else (t2-t1)
    hit=hit_amount(t,0.12)
    dxw=0
    if not first:
        p=clamp01((t-t1)/0.28); dxw=(1-ease_out(p))*-W*0.9
    f=photo(nm,ls,ld,1.0,1.16,(0.04 if ci%2 else -0.04,-0.03),punch=0.07*hit,dx=dxw)
    if not first:
        p=clamp01((t-t1)/0.28)
        if p<1: f=motion_blur(f,int((1-p)*70))
    f=shade(f,GRAD_TB)
    dots(f,ci,4,LY['dots'])
    num=txt('0%d'%(ci+1),70,SAND,FR,rtl=False,shadow=0.4,pad=10)
    pn=clamp01((t-t0)/0.35); blit(f,num,LY['numx'],LY['numy'],1.0,ease_out(pn))
    spr=txt(name,LY['names'],CREAM,FB,shadow=0.6,max_w=960)
    pnm=clamp01((t-t0-0.08)/0.55)
    blit(f,spr,W/2,LY['namey'],1.0,ease_out(clamp01(pnm*2)),reveal=ease_out(pnm))
    tg=txt(tag,LY['tags'],SAND,FR,shadow=0.55,max_w=940)
    ptg=clamp01((t-t0-0.45)/0.5); blit(f,tg,W/2,LY['tagy'],1.0,ease_out(ptg),reveal=ease_out(ptg))
    return f

def S_duvet(t):
    e0,e1,e2=48,52,56
    t0,t1,t2=Et(e0),Et(e1),Et(e2)
    first=t<t1
    nm='duvet-01-sister-holding-newborn.jpg' if first else 'duvet-03-sleeping-overhead.jpg'
    ls=(t-t0) if first else (t-t1); ld=(t1-t0) if first else (t2-t1)
    dxw=0
    if not first:
        p=clamp01((t-t1)/0.28); dxw=(1-ease_out(p))*W*0.9
    f=photo(nm,ls,ld,1.0,1.14,(0,-0.03),punch=0.07*hit_amount(t,0.12),dx=dxw)
    if not first:
        p=clamp01((t-t1)/0.28)
        if p<1: f=motion_blur(f,int((1-p)*70))
    f=shade(f,GRAD_TB)
    dots(f,4,5,LY['dots'])
    num=txt('05',70,SAND,FR,rtl=False,shadow=0.4,pad=10); blit(f,num,LY['numx'],LY['numy'],1.0,ease_out(clamp01((t-t0)/0.35)))
    spr=txt('פינת\nהפוך הלבן',LY['names']-20,CREAM,FB,shadow=0.6,max_w=960)
    pnm=clamp01((t-t0-0.08)/0.55); blit(f,spr,W/2,LY['namey'],1.0,ease_out(clamp01(pnm*2)),reveal=ease_out(pnm))
    tg=txt('אפשרות נוספת: פוך לבן ואקססוריז',LY['tags']-2,SAND,FR,shadow=0.55,max_w=940)
    ptg=clamp01((t-t0-0.45)/0.5); blit(f,tg,W/2,LY['tagy'],1.0,ease_out(ptg),reveal=ease_out(ptg))
    return f

def S_flurry(t):
    k=int((t-Et(56))/E); k=max(0,min(15,k)); lt=(t-Et(56))-k*E
    nm=FLURRY[k]
    sh=(random.Random(k).uniform(-10,10),random.Random(k+99).uniform(-8,8))
    f=photo(nm,lt,E,1.0,1.10,(random.Random(k+5).uniform(-.03,.03),0),punch=0.05*hit_amount(t,0.07),dx=sh[0]*hit_amount(t,0.1),dy=sh[1]*hit_amount(t,0.1),rot=random.Random(k+7).uniform(-1.3,1.3))
    # shutter blink: first 2 frames darker
    if lt<2/FPS: f=(f.astype(np.float32)*(0.25+0.375*(lt*FPS))).astype(np.uint8)
    f=shade(f,GRAD_TB)
    # big words across the flurry
    if t<Et(64): a=txt('כל פינה',LY['flz'],CREAM,FB,shadow=0.65,max_w=980); pp=clamp01((t-Et(56))/0.3)
    else: a=txt('אור אחר',LY['flz'],CREAM,FB,shadow=0.65,max_w=980); pp=clamp01((t-Et(64))/0.3)
    blit(f,a,W/2,LY['flt'],1+0.15*(1-ease_out(pp)),ease_out(clamp01(pp*2)))
    # counter 01..14
    c=txt('%02d'%(k+1),64,SAND,FR,rtl=False,shadow=0.5,pad=8); blit(f,c,LY['flc'][0],LY['flc'][1],1.0,1.0)
    return f

PRICES=[('חצי שעה',180,1,72),('שעה',250,2,80),('שעה וחצי',330,3,88),('שעתיים',410,4,96)]
PBG=['piano-09-baby-on-rug.jpg','duvet-03-sleeping-overhead.jpg','boho-09-overhead-newborn.jpg','piano-06-overhead-three-kids.jpg']
PCOL=[(156,111,94),(45,61,43),(112,78,66),(62,48,41)]
def ruler(f,filled,p_anim,y=None):
    y=y if y is not None else (1060 if F45 else 1600)
    n=8; gap=14; bw=(W-2*90-gap*(n-1))/n
    for i in range(n):
        x=90+i*(bw+gap)
        rect_alpha(f,x,y,x+bw,y+54,CREAM,0.22,r=12)
        if i<filled:
            pa=ease_out(clamp01(p_anim*filled-i+0.0))
            rect_alpha(f,x,y,x+bw*pa,y+54,SAGE,0.98,r=12)

def numrow(f,val,final,cy,size_n,size_s,color_n,color_s,bounce,a_n,a_s,maxw=900,shadow=0.55):
    num=txt(str(val),size_n,color_n,FB,rtl=False,shadow=shadow,pad=20)
    fin=txt(str(final),size_n,color_n,FB,rtl=False,shadow=shadow,pad=20)
    sk=txt('₪',size_s,color_s,FB,rtl=False,shadow=0.5 if shadow else 0,pad=10)
    gap=10; tot=(fin.shape[1]*bounce)+gap+sk.shape[1]; sc=min(1.0,maxw/tot)
    nw=fin.shape[1]*bounce*sc; sw=sk.shape[1]*sc
    blit(f,num,W/2+(sw+gap)/2,cy,bounce*sc,a_n)
    blit(f,sk,W/2-(nw+gap)/2,cy-60*sc,sc,a_s)

def S_price(t,pi):
    label,price,blocks,e0=PRICES[pi]; t0=Et(e0); lt=t-t0
    bg=blurred(PBG[pi],6+pi%2*2)
    f=photo_blur_motion(bg,lt)
    f=fill(f,PCOL[pi],0.80)
    f=shade(f,VIG)
    # label (top)
    top=txt('סטודיו לייפסטייל',54,SAND,FR,shadow=0.3,pad=10); blit(f,top,W/2,(200 if F45 else 250),1.0,ease_out(clamp01(lt/0.4)))
    lab=txt(label,(185 if F45 else 210),CREAM,FB,shadow=0.5,max_w=960)
    pl=clamp01((lt-0.05)/0.45); blit(f,lab,W/2,(470 if F45 else 620),1+0.25*(1-ease_out(pl)),ease_out(clamp01(pl*2)),reveal=ease_out(pl))
    # counting number
    pc=clamp01((lt-0.18)/0.6); val=int(round(price*ease_out(pc)))
    if pc<1 and (int(lt*FPS)%2==0): val=int(val*random.Random(int(lt*FPS)).uniform(0.9,1.1))
    bounce=1+0.06*math.exp(-max(0,lt-0.8)*9)*math.sin((lt-0.8)*40) if lt>0.8 else 1
    numrow(f,val,price,(760 if F45 else 1050),(340 if F45 else 400),(180 if F45 else 210),WHITE,SAGE,bounce,ease_out(clamp01((lt-0.12)/0.25)),ease_out(clamp01((lt-0.5)/0.3)))
    ruler(f,blocks,ease_out(clamp01((lt-0.2)/0.7)))
    cap=txt('חצאי שעה',46,SAND,FR,shadow=0.3,pad=8); blit(f,cap,W/2,(1145 if F45 else 1690),1.0,0.75*ease_out(clamp01((lt-0.5)/0.4)))
    if pi>=2:
        ex=txt('כל חצי שעה נוספת: 80 ₪',66 if pi==2 else 78,CREAM if pi==3 else SAND,FB if pi==3 else FR,shadow=0.4,max_w=960)
        pe=clamp01((lt-(0.7 if pi==3 else 0.9))/0.5); blit(f,ex,W/2,(1240 if F45 else 1810),1.0,ease_out(pe),reveal=ease_out(pe))
    return f
def photo_blur_motion(bg,lt):
    z=1.0+0.06*lt
    M=np.array([[z,0,W/2-W/2*z],[0,z,H/2-H/2*z]],np.float32)
    return cv2.warpAffine(bg,M,(W,H),flags=cv2.INTER_LINEAR,borderMode=cv2.BORDER_REFLECT)

_arch={}
def arch_photo(name,w,h,focus=(0.5,0.5),zoom=1.0,path=None):
    im=P(name if path is None else path)
    v=view(im,zoom,focus[0],focus[1],size=(w,h))
    m=np.zeros((h,w),np.uint8); r=w//2
    cv2.ellipse(m,(r,r),(r,r),0,180,360,255,-1,cv2.LINE_AA); cv2.rectangle(m,(0,r),(w-1,h-1),255,-1)
    return v,m
def paste(frame,img,m,x,y,alpha=1.0):
    h,w=img.shape[:2]
    x0,y0=max(0,x),max(0,y); x1,y1=min(W,x+w),min(H,y+h)
    if x1<=x0 or y1<=y0: return
    a=(m[y0-y:y1-y,x0-x:x1-x].astype(np.float32)/255*alpha)[:,:,None]
    roi=frame[y0:y1,x0:x1].astype(np.float32)
    frame[y0:y1,x0:x1]=np.clip(roi*(1-a)+img[y0-y:y1-y,x0-x:x1-x].astype(np.float32)*a,0,255).astype(np.uint8)

def S_combo(t):
    t0=Et(104); lt=t-t0
    f=np.zeros((H,W,3),np.uint8); f[:]=bgr(FOREST)
    glow=np.clip(1-((yy-H*0.35)/(H*0.5))**2,0,1)[:,:,None]*np.array([20,28,18],np.float32)
    f=np.clip(f.astype(np.float32)+glow,0,255).astype(np.uint8)
    if F45: aw,ah,ay,py,ly_,ny,nsz,ssz,hy,hsz,y2_,sz2,lsz=310,430,100,320,575,790,330,170,985,80,1095,52,40
    else:   aw,ah,ay,py,ly_,ny,nsz,ssz,hy,hsz,y2_,sz2,lsz=400,560,250,500,880,1230,400,200,1500,92,1650,60,46
    va,ma=arch_photo('piano-08-baby-curtain-blue.jpg',aw,ah,(0.5,0.5),1.0+0.05*lt)
    vb,mb=arch_photo('x',aw,ah,(0.5,0.62),1.0+0.05*lt,path=REPO+'public/email/studio-photo-1.jpg')
    pa=ease_out(clamp01(lt/0.5)); pb=ease_out(clamp01((lt-0.12)/0.5))
    paste(f,va,ma,W//2+40,int(ay+(1-pa)*120),pa)
    paste(f,vb,mb,W//2-40-aw,int(ay+(1-pb)*120),pb)
    plus=txt('+',170,SAGE,FB,rtl=False,pad=8); blit(f,plus,W/2,py,1.0,ease_out(clamp01((lt-0.4)/0.3)))
    l1=txt('סטודיו לייפסטייל',lsz,SAND,FR,shadow=0,max_w=380,pad=8); l2=txt('הסטודיו הקלאסי',lsz,SAND,FR,shadow=0,max_w=380,pad=8)
    pl=ease_out(clamp01((lt-0.45)/0.4))
    blit(f,l1,W//2+40+aw/2,ly_,1.0,pl); blit(f,l2,W//2-40-aw/2,ly_,1.0,pl)
    pc=clamp01((lt-0.2)/0.6); val=int(round(300*ease_out(pc)))
    bn=1+0.05*math.exp(-max(0,lt-0.8)*8)*math.sin(max(0,lt-0.8)*40)
    numrow(f,val,300,ny,nsz,ssz,CREAM,SAGE,bn,ease_out(clamp01((lt-0.2)/0.25)),ease_out(clamp01((lt-0.5)/0.3)),shadow=0.0)
    lh=txt('לשעה, על כל הזמן',hsz,CREAM,FB,max_w=900); pp=clamp01((lt-0.7)/0.45); blit(f,lh,W/2,hy,1.0,ease_out(pp),reveal=ease_out(pp))
    lt2=txt('בשני הסטודיואים ביחד',sz2,SAGE,FR,max_w=900); pp2=clamp01((lt-0.95)/0.45); blit(f,lt2,W/2,y2_,1.0,ease_out(pp2),reveal=ease_out(pp2))
    f=shade(f,VIG)
    return f

_logo=None
def S_end(t):
    global _logo
    t0=Et(112); lt=t-t0
    f=np.zeros((H,W,3),np.uint8); f[:]=bgr(CREAM)
    if F45: aw,ah,ay,lgw,lgy,ty,tsz,by,bw,bh,bsz,uy,usz,phy,phs=520,600,60,430,800,925,112,1010,640,100,50,1150,54,1230,46
    else:   aw,ah,ay,lgw,lgy,ty,tsz,by,bw,bh,bsz,uy,usz,phy,phs=640,820,110,520,1075,1260,128,1380,700,120,58,1590,62,1685,52
    va,ma=arch_photo('curtain-1.jpg',aw,ah,(0.5,0.45),1.0+0.04*lt)
    pa=ease_out(clamp01(lt/0.5)); paste(f,va,ma,(W-aw)//2,int(ay+(1-pa)*70),pa)
    lg=cv2.imread(REPO+'src/assets/logo-green.png',cv2.IMREAD_UNCHANGED)
    ys_,xs_=np.where(lg[:,:,3]>10); lg=lg[ys_.min():ys_.max()+1,xs_.min():xs_.max()+1]
    lg=cv2.resize(lg,(lgw,int(lg.shape[0]*lgw/lg.shape[1])),interpolation=cv2.INTER_AREA)
    pl=ease_out(clamp01((lt-0.15)/0.45)); blit(f,lg,W/2,lgy,1.0,pl)
    t1=txt('סטודיו לייפסטייל',tsz,INK,FB,max_w=940); p1=clamp01((lt-0.3)/0.45); blit(f,t1,W/2,ty,1.0,ease_out(p1),reveal=ease_out(p1))
    pb=ease_out(clamp01((lt-0.55)/0.4))
    rect_alpha(f,W/2-bw/2,by+(1-pb)*30,W/2+bw/2,by+bh+(1-pb)*30,FOREST,pb,r=bh//2)
    bt=txt('לבקשת הזמנה באתר',bsz,CREAM,FB,max_w=bw-60,pad=8); blit(f,bt,W/2,by+bh/2+(1-pb)*30,1.0,pb)
    u=txt('sweetbabyphoto.shop',usz,INK,FB,rtl=False,pad=8); pu=ease_out(clamp01((lt-0.8)/0.4)); blit(f,u,W/2,uy,1.0,pu)
    ph=txt('054-852-9277',phs,CLAY,FR,rtl=False,pad=8); blit(f,ph,W/2,phy,1.0,pu)
    f=shade(f,np.dstack([np.clip(1-0.12*(((xx-W/2)/(W/2))**2+((yy-H/2)/(H/2))**2-0.3),0.85,1)]*3))
    return f

def render(t):
    e=t/E
    if e<16: f=S_hook(t)
    elif e<48:
        ci=int((e-16)//8); f=S_corner(t,ci)
    elif e<56: f=S_duvet(t)
    elif e<72: f=S_flurry(t)
    elif e<104: f=S_price(t,int((e-72)//8))
    elif e<112: f=S_combo(t)
    else: f=S_end(t)
    # global hits: flash + rgb split + occasional slice glitch
    ha=hit_amount(t,0.09)
    lh=last_hit(t)
    if lh is not None and ha>0.02:
        f=rgb_split(f,int(26*ha) if (e>=56) else int(14*ha))
        if int((t-lh)*FPS)<=2 and 16<=e<104 and random.Random(int(lh*100)).random()<0.65:
            f=slice_glitch(f,int(lh*1000)+int((t-lh)*FPS),7,55)
        f=flash(f,0.30*ha*(1.4 if 56<=e<72 else 1.0),CREAM)
    # opening black-to-image + final fade
    if t<0.10: f=fill(f,CREAM,0.8*(1-t/0.10))
    if t>DUR-0.45: f=fill(f,CREAM,clamp01((t-(DUR-0.45))/0.45)*0.0)
    # grain
    n=NOISE[int(t*FPS)%4]
    f=cv2.addWeighted(f,1.0,n,0.05,-0.05*128)
    return f
DUR=30.0
if __name__=='__main__':
    mode=sys.argv[1]
    if mode=='still':
        out=sys.argv[2]; times=[float(x) for x in sys.argv[3:]]
        tiles=[]
        for t in times:
            fr=render(t); tiles.append(cv2.resize(fr,(360,640),interpolation=cv2.INTER_AREA))
        cols=min(6,len(tiles)); rows=(len(tiles)+cols-1)//cols
        sheet=np.full((rows*640,cols*360,3),30,np.uint8)
        for i,tl in enumerate(tiles): sheet[(i//cols)*640:(i//cols+1)*640,(i%cols)*360:(i%cols+1)*360]=tl
        cv2.imwrite(out,sheet,[cv2.IMWRITE_JPEG_QUALITY,88])
    elif mode=='full':
        out=sys.argv[2]; n=int(DUR*FPS)
        cmd=['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','bgr24','-s',f'{W}x{H}','-r',str(FPS),'-i','-','-an','-c:v','libx264','-preset','medium','-crf','17','-pix_fmt','yuv420p',out]
        pr=subprocess.Popen(cmd,stdin=subprocess.PIPE)
        for i in range(n):
            pr.stdin.write(render(i/FPS).tobytes())
            if i%90==0: print('frame',i,flush=True)
        pr.stdin.close(); pr.wait(); print('done')
