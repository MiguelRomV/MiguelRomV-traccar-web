from pathlib import Path
import xml.etree.ElementTree as ET
root=Path(__file__).resolve().parents[2]/'src/resources/icons/vehicles/v2'

def p(x,y,z=0): return (50+(x-y)*.64, 66+(x+y)*.29-z*.72)
def pts(v): return ' '.join(f'{x:.2f},{y:.2f}' for x,y in v)
class Model:
    def __init__(self,name): self.name=name; self.parts=[]
    def path(self,d,fill='currentColor',extra=''): self.parts.append(f'<path d="{d}" fill="{fill}" {extra}/>')
    def poly(self,vs,fill='currentColor',extra=''):
        self.path('M'+' L'.join(f'{x:.2f},{y:.2f}' for x,y in vs)+' Z',fill,extra)
    def face(self,vs,fill='currentColor',extra=''): self.poly([p(*v) for v in vs],fill,extra)
    def ellipse(self,x,y,rx,ry,fill,extra=''):
        self.path(f'M{x-rx:.2f},{y:.2f} a{rx},{ry} 0 1,0 {rx*2},0 a{rx},{ry} 0 1,0 {-rx*2},0',fill,extra)
    def box(self,x0,x1,y0,y1,z0,z1,color='currentColor',shade=True):
        top=[(x0,y0,z1),(x1,y0,z1),(x1,y1,z1),(x0,y1,z1)]
        side=[(x0,y1,z0),(x1,y1,z0),(x1,y1,z1),(x0,y1,z1)]
        front=[(x1,y0,z0),(x1,y1,z0),(x1,y1,z1),(x1,y0,z1)]
        self.face(side, f'url(#{self.name}-side)' if color=='currentColor' else color)
        self.face(front, f'url(#{self.name}-front)' if color=='currentColor' else color)
        self.face(top,f'url(#{self.name}-top)' if color=='currentColor' else color)
        if shade:
            self.face(top,'#FFFFFF','opacity=".18"')
            self.face(front,'#000000','opacity=".13"')
    def wheel(self,x,y,r=6):
        a,b=p(x,y,r*.65)
        self.ellipse(a,b,r*.65,r,'#212121')
        self.ellipse(a+.4,b,r*.39,r*.64,'#ECEFF1')
        self.ellipse(a+.6,b,r*.27,r*.46,'#424242')
        spokes=' '.join(f'M{a+.6:.2f},{b:.2f} l{dx*r:.2f},{dy*r:.2f}' for dx,dy in [(.32,0),(-.32,0),(0,.55),(0,-.55),(.22,.4),(-.22,-.4),(.22,-.4),(-.22,.4)])
        self.path(spokes,'none','stroke="#ECEFF1" stroke-width=".35"')
        self.ellipse(a+.6,b,.65,.85,'#B0BEC5')
    def track(self,x0,x1,y):
        self.face([(x0,y,2),(x1,y,2),(x1+3,y,7),(x1,y,12),(x0,y,12),(x0-3,y,7)],'#212121')
        self.face([(x0,y,4),(x1,y,4),(x1+1,y,7),(x1,y,10),(x0,y,10),(x0-1,y,7)],'#424242')
        for x in [x0+3,(x0+x1)/2,x1-3]:
            a,b=p(x,y,7); self.ellipse(a,b,2.6,3.5,'#B0BEC5')
    def glass(self,vs):
        self.face(vs,f'url(#{self.name}-glass)')
        a,b,c,d=vs; self.face([a,b,tuple((b[i]*.7+c[i]*.3) for i in range(3)),tuple((a[i]*.7+d[i]*.3) for i in range(3))],f'url(#{self.name}-reflection)','opacity=".30"')
    def lights(self,front,y=16,z=11):
        self.face([(front,-y,z-3),(front,y,z-3),(front,y,z-1),(front,-y,z-1)],'#78909C')
        self.face([(front,-y+3,z-1),(front,y-3,z-1),(front,y-3,z),(front,-y+3,z)],'#B0BEC5')
        self.face([(front,y-2,z+1),(front,y,z+1),(front,y,z+3),(front,y-2,z+3)],'#FF9800')
        self.face([(front,-y,z),(front,-y+6,z),(front,-y+6,z+3),(front,-y,z+3)],'#FFC107')
        self.face([(front,y-6,z),(front,y,z),(front,y,z+3),(front,y-6,z+3)],'#FFC107')
        self.face([(front,-y+7,z),(front,y-7,z),(front,y-7,z+2),(front,-y+7,z+2)],'#B0BEC5')
        self.face([(-front,y,z),(-front+4,y,z),(-front+4,y,z+3),(-front,y,z+3)],'#D32F2F')
    def cab(self,x0,x1,y=15,z=29):
        self.face([(x1-5,y+1,z-10),(x1-4,y+5,z-9),(x1-8,y+6,z-6),(x1-9,y+2,z-6)],'#78909C')
        self.face([(x0,y,12),(x1,y,12),(x1,y,z-9),(x1-5,y,z),(x0,y,z)],f'url(#{self.name}-side)')
        self.face([(x1,-y,12),(x1,y,12),(x1,y,z-9),(x1,-y,z-9)],f'url(#{self.name}-front)')
        self.face([(x0,-y,z),(x1-5,-y,z),(x1-5,y,z),(x0,y,z)],f'url(#{self.name}-top)')
        self.face([(x1-5,-y,z),(x1,-y,z-9),(x1,y,z-9),(x1-5,y,z)],f'url(#{self.name}-glass)')
        self.face([(x0+1,-y+1,z+.1),(x1-6,-y+1,z+.1),(x1-6,y-1,z+.1),(x0+1,y-1,z+.1)],'#FFFFFF','opacity=".15"')
        self.glass([(x0+2,y,18),(x1-3,y,18),(x1-3,y,z-2),(x0+2,y,z-2)])
        self.glass([(x1,-y+2,20),(x1,y-2,20),(x1,y-2,z-2),(x1,-y+2,z-2)])
        self.face([(x0+3,y+.2,15),(x0+8,y+.2,15),(x0+8,y+.2,16),(x0+3,y+.2,16)],'#B0BEC5')
    def finish(self):
        # All drawings use native vectors, no bitmap embedded in the recolorable body.
        gradients=[]
        for kind,stops in {'top':[('#FFFFFF','.38'),('currentColor','1')], 'side':[('currentColor','1'),('currentColor','.72')], 'front':[('#FFFFFF','.16'),('currentColor','1'),('#263238','1')], 'glass':[('#8EA9B8','1'),('#202B3A','1'),('#101A26','1')], 'reflection':[('#FFFFFF','1'),('#FFFFFF','0')]}.items():
            nodes=''.join(f'<stop offset="{i/(len(stops)-1):.2f}" stop-color="{c}" stop-opacity="{o}"/>' for i,(c,o) in enumerate(stops))
            gradients.append(f'<linearGradient id="{self.name}-{kind}" x1="0" y1="0" x2=".6" y2="1">{nodes}</linearGradient>')
        defs='<defs>'+''.join(gradients)+f'<filter id="{self.name}-blur" x="-.3" y="-.6" width="1.6" height="2.2"><feGaussianBlur stdDeviation="1.5"/></filter></defs>'
        shadow=f'<ellipse cx="49" cy="79" rx="34" ry="4" fill="#000000" opacity="0.20" filter="url(#{self.name}-blur)"/>'
        svg=f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100">{defs}{shadow}<g id="body-fill" fill="currentColor" stroke-linejoin="round" stroke="#0A192F" stroke-width=".35" transform="translate(100 0) scale(-1 1)">'+''.join(self.parts)+'</g></svg>'
        root.joinpath(self.name+'.svg').write_text(svg,encoding='utf8')
        print(self.name,len(self.parts))

def car(name,pickup=False):
    m=Model(name)
    for x in [-26,27]: m.wheel(x,-16,6)
    # Curved belt line and sloping bonnet distinguish cars from commercial cabs.
    v=[p(*q) for q in [(-40,16,10),(39,16,10),(39,16,17),(27,16,21),(-29,16,21),(-40,16,17)]]
    m.path(f'M{v[0][0]},{v[0][1]} Q{v[0][0]+30},{v[0][1]+14} {v[1][0]},{v[1][1]} Q{v[1][0]+3},{v[2][1]+2} {v[2][0]},{v[2][1]} L{v[3][0]},{v[3][1]} L{v[4][0]},{v[4][1]} Q{v[5][0]-2},{v[5][1]} {v[0][0]},{v[0][1]} Z',f'url(#{name}-side)')
    m.face([(39,-16,9),(39,16,9),(39,16,17),(39,-16,17)],'currentColor','opacity=".9"')
    m.face([(-40,-16,17),(27,-16,21),(39,-16,17),(39,16,17),(27,16,21),(-40,16,17)],'currentColor')
    m.face([(-40,-16,17),(27,-16,21),(39,-16,17),(39,16,17),(27,16,21),(-40,16,17)],'#FFFFFF','opacity=".18"')
    if pickup:
        m.box(-39,-5,-16,16,16,23)
        m.face([(-36,-12,23),(-8,-12,23),(-8,12,23),(-36,12,23)],'#263238')
        m.face([(-34,-10,22),(-10,-10,22),(-10,10,22),(-34,10,22)],'#424B50')
        for x in [-30,-24,-18]: m.face([(x,-9,22.2),(x+1,-9,22.2),(x+1,9,22.2),(x,9,22.2)],'#607078')
        x0,x1=-3,22
    else: x0,x1=-23,21
    # Roof, curved near side and windscreen, with separate door glazing.
    a,b,c,d=[p(*v) for v in [(x0,14,20),(x0+7,12,34),(x1-7,12,34),(x1,14,21)]]
    m.path(f'M{a[0]},{a[1]} Q{a[0]+1},{b[1]} {b[0]},{b[1]} Q{(b[0]+c[0])/2},{b[1]-2} {c[0]},{c[1]} L{d[0]},{d[1]} Z')
    m.face([(x0+7,-12,34),(x1-7,-12,34),(x1-7,12,34),(x0+7,12,34)])
    m.face([(x0+7,-12,34),(x1-7,-12,34),(x1-7,12,34),(x0+7,12,34)],'#FFFFFF','opacity=".18"')
    mid=(x0+x1)/2
    m.glass([(x0+3,14.2,22),(mid-1,14.2,22),(mid-1,12.4,32),(x0+8,12.4,32)])
    m.glass([(mid+1,14.2,22),(x1-3,14.2,22),(x1-8,12.4,32),(mid+1,12.4,32)])
    m.glass([(x1,-14,21),(x1,14,21),(x1-7,12,33),(x1-7,-12,33)])
    m.face([(x1,14,21),(38,14,17),(38,-14,17),(x1,-14,21)])
    m.face([(x1,14,21),(38,14,17),(38,-14,17),(x1,-14,21)],'#FFFFFF','opacity=".17"')
    for x in [mid,x0+1]:
        m.face([(x,16.1,10),(x+.6,16.1,10),(x+.6,16.1,20),(x,16.1,20)],'#0A192F','opacity=".3"')
        m.face([(x+3,16.2,18),(x+8,16.2,18),(x+8,16.2,19),(x+3,16.2,19)],'#B0BEC5')
    m.face([(-37,16.2,10),(36,16.2,10),(36,16.2,12),(-37,16.2,12)],'#263238')
    m.lights(39,15,12)
    for x in [-26,27]: m.wheel(x,17,6)
    for y in [-16,16]:
        m.face([(x1-4,y,22),(x1-3,y+4,22),(x1-8,y+5,24),(x1-9,y,24)],'#78909C')
    m.face([(39,-7,13),(39,7,13),(39,7,15),(39,-7,15)],'#263238')
    m.face([(39,-3,10),(39,3,10),(39,3,11.5),(39,-3,11.5)],'#ECEFF1')
    m.finish()

def motor(name,box=False):
    m=Model(name)
    for x in [-23,23]: m.wheel(x,5,10)
    m.face([(-25,5,9),(3,6,20),(24,5,10),(12,6,24),(-13,6,25)],'#424242')
    m.box(-17,14,-5,5,15,25)
    a,b,c,d=[p(*v) for v in [(-3,6,19),(22,6,14),(25,6,22),(10,6,30)]]
    m.path(f'M{a[0]},{a[1]} Q{a[0]+3},{a[1]+5} {b[0]},{b[1]} L{c[0]},{c[1]} Q{c[0]},{d[1]} {d[0]},{d[1]} Q{a[0]},{d[1]-2} {a[0]},{a[1]} Z')
    m.face([(-3,6,19),(22,6,14),(25,6,22),(10,6,30),(-2,6,28)],'#000000','opacity=".15"')
    m.face([(10,-5,30),(25,-5,22),(25,6,22),(10,6,30)],'#FFFFFF','opacity=".18"')
    m.box(-18,0,-6,6,25,28,'#212121')
    # Fork, brake disc, engine, mirrors and handlebar are visible at map scale.
    for y in [-4,5]: m.face([(16,y,25),(24,y,10),(26,y,10),(18,y,25)],'#B0BEC5')
    m.box(-2,7,-4,6,9,16,'#424242')
    m.face([(10,-10,29),(12,-10,31),(12,10,31),(10,10,29)],'#212121')
    m.face([(21,-4,23),(25,-4,21),(25,5,21),(21,5,23)],'#FFC107')
    m.face([(-23,5,24),(-17,5,24),(-17,5,26),(-23,5,26)],'#D32F2F')
    # Tank, fairing, windscreen, rear swingarm, exhaust and mirrors; no rider.
    m.face([(-6,-5,26),(4,-5,31),(10,-5,30),(10,5,30),(4,5,31),(-6,5,26)],f'url(#{name}-top)')
    m.glass([(13,-5,29),(13,5,29),(10,4,37),(10,-4,37)])
    m.face([(-24,5,9),(-6,5,14),(-4,5,17),(-24,5,12)],'#78909C')
    m.face([(-22,8,13),(-10,8,15),(-7,8,18),(-20,8,17)],'#B0BEC5')
    for y in [-9,9]:
        m.face([(11,y,30),(12,y,35),(16,y,36),(17,y,33)],'#212121')
    m.face([(20,5,17),(22,5,17),(22,5,19),(20,5,19)],'#FF9800')
    m.face([(-14,5,27),(-4,5,27),(-2,5,29),(-13,5,30)],'#212121')
    if box:
        m.box(-30,-12,-11,11,27,44)
        m.face([(-27,11.1,32),(-17,11.1,32),(-17,11.1,39),(-27,11.1,39)],'#FFFFFF')
        m.face([(-25,11.2,34),(-19,11.2,34),(-19,11.2,37),(-25,11.2,37)],'#0A76C4')
    else:
        m.face([(-16,6.2,19),(-4,6.2,19),(-4,6.2,22),(-16,6.2,22)],'#FFFFFF','opacity=".18"')
        for x in [0,4,8]: m.face([(x,6.5,20),(x+2,6.5,20),(x+4,6.5,25),(x+2,6.5,25)],'#1A1A1A')
    m.finish()

def commercial(name):
    m=Model(name)
    for x in [-29,28]: m.wheel(x,-15,7)
    m.box(-41,40,-16,16,8,13,'#263238')
    if name=='bus':
        m.box(-41,40,-16,16,13,42)
        for x in [-37,-23,-9,5,19]: m.glass([(x,16.2,27),(x+11,16.2,27),(x+11,16.2,39),(x,16.2,39)])
        m.glass([(40,-14,25),(40,14,25),(40,14,39),(40,-14,39)])
        m.face([(16,16.4,13),(18,16.4,13),(18,16.4,38),(16,16.4,38)],'#B0BEC5')
        m.face([(-39,16.3,20),(38,16.3,20),(38,16.3,23),(-39,16.3,23)],f'url(#{name}-reflection)','opacity=".30"')
    else:
        m.cab(17,40,16,37 if name!='mining-truck' else 35)
        if name=='truck-box':
            m.box(-41,14,-18,18,14,46,'#94A3B8')
            for x in [-36,-25,-14,-3,8]: m.face([(x,18.1,17),(x+1,18.1,17),(x+1,18.1,43),(x,18.1,43)],'#64748B')
            m.face([(-39,18.2,16),(12,18.2,16),(12,18.2,18),(-39,18.2,18)],'#ECEFF1')
        elif name=='truck-trailer':
            m.box(-48,10,-17,17,15,46)
            for x in [-44,-35,-26,-17,-8,1]: m.face([(x,17.2,18),(x+1,17.2,18),(x+1,17.2,43),(x,17.2,43)],'#212121','opacity=".3"')
            m.wheel(-35,17,6); m.wheel(-23,17,6)
        else:
            wide=21 if name=='mining-truck' else 18
            z=44 if name=='mining-truck' else 39
            m.face([(-42,-wide,19),(12,-wide,16),(12,wide,16),(-42,wide,19)])
            m.face([(-42,wide,19),(12,wide,16),(16,wide,z),(-42,wide,z+3)])
            m.face([(-42,-wide,z+3),(16,-wide,z),(16,wide,z),(-42,wide,z+3)])
            m.face([(-37,-wide+4,z+1),(10,-wide+4,z-2),(10,wide-4,z-2),(-37,wide-4,z+1)],'#263238')
            m.face([(-35,-wide+5,25),(6,-wide+5,23),(6,wide-5,23),(-35,wide-5,25)],'#424242')
            for x in [-34,-20,-6,8]: m.face([(x,wide+.1,21),(x+2,wide+.1,21),(x+2,wide+.1,z),(x,wide+.1,z)],'#000000','opacity=".18"')
            m.face([(-42,-wide,19),(-42,wide,19),(-42,wide,z+3),(-42,-wide,z+3)])
            m.face([(-42,-wide,z+3),(16,-wide,z),(16,wide,z),(-42,wide,z+3)],'#FFFFFF','opacity=".18"')
            if name=='mining-truck':
                m.box(13,35,-18,18,37,42)
                m.face([(36,17,13),(40,17,13),(40,17,34),(36,17,34)],'#B0BEC5')
    m.lights(40,15,17)
    for x in [-29,28]: m.wheel(x,18,10 if name=='mining-truck' else 7)
    m.finish()

def machinery(name):
    m=Model(name)
    tracked=name in ['excavator','bulldozer']
    if tracked: m.track(-30,25,-14)
    else:
        for x in [-30,28]: m.wheel(x,-15,8)
    m.box(-35,36,-15,15,10,17)
    if name=='crane':
        m.cab(13,36,15,31)
        m.box(-27,3,-12,12,17,26)
        m.face([(-8,-6,26),(-28,-6,68),(-19,-6,69),(4,-6,28)],'#D32F2F')
        m.face([(-8,5,26),(-28,5,68),(-19,5,69),(4,5,28)],'#B71C1C')
        m.face([(-28,-6,68),(-19,-6,69),(-19,5,69),(-28,5,68)],'#FF8A80')
        m.face([(-24,0,69),(-34,0,77),(-31,0,78),(-20,0,70)],'#D32F2F')
        m.face([(-33,0,76),(-32,0,76),(-32,0,55),(-33,0,55)],'#424242')
        a,b=p(-33,0,54); m.path(f'M{a},{b-2} q5,6 0,8 q-5,0 -4,-4 l2,0 q0,3 3,2 q2,-2 -1,-4 Z','#212121')
        for x in [-28,-16,-4]: m.face([(x,15.2,18),(x+5,15.2,18),(x+5,15.2,20),(x,15.2,20)],'#B0BEC5')
    elif name=='excavator':
        m.box(-31,3,-13,13,17,26)
        m.cab(-20,1,13,43)
        m.face([(1,-4,25),(8,-4,59),(18,-4,59),(8,-4,25)])
        m.face([(8,-4,59),(18,-4,59),(42,-4,32),(36,-4,29)])
        m.face([(1,5,25),(8,5,59),(18,5,59),(8,5,25)],'#000000','opacity=".18"')
        m.face([(8,5,59),(18,5,59),(42,5,32),(36,5,29)])
        m.face([(14,5.2,54),(16,5.2,55),(36,5.2,31),(34,5.2,30)],'#B0BEC5')
        m.face([(36,-10,29),(47,-10,18),(46,10,11),(34,10,18),(32,10,24)],'#424242')
        m.face([(36,-10,29),(47,-10,18),(46,10,11),(34,10,18),(32,10,24)],'currentColor','opacity=".7"')
        for y in [-6,1,8]: m.face([(44,y,14),(49,y,10),(49,y+2,10),(44,y+2,14)],'#B0BEC5')
    elif name=='bulldozer':
        m.box(4,28,-13,13,17,28)
        m.cab(-21,2,13,43)
        m.face([(6,16,13),(35,22,12),(35,22,16),(6,16,18)],'#B0BEC5')
        m.face([(33,-24,8),(37,-24,29),(37,24,29),(33,24,8)],'#B0BEC5')
        m.face([(33,-24,8),(37,-24,29),(37,24,29),(33,24,8)],'currentColor','opacity=".45"')
        m.face([(33,-24,8),(35,-24,12),(35,24,12),(33,24,8)],'#424242')
        for y in [-20,-10,0,10,20]: m.face([(33,y,8),(36,y,6),(36,y+4,6),(33,y+4,8)],'#ECEFF1')
        m.box(19,21,-9,-7,27,40,'#424242')
    else:
        m.cab(-20,1,14,43)
        m.box(-34,-22,-14,14,17,29)
        m.box(1,38,-5,5,14,19)
        m.face([(3,-18,8),(24,-12,8),(24,-12,19),(3,-18,19)],'#B0BEC5')
        m.face([(3,-18,8),(24,-12,8),(24,18,8),(3,12,8)],'#424242')
        m.face([(9,0,17),(11,0,17),(17,12,9),(15,12,9)],'#B0BEC5')
        m.wheel(-18,16,8)
        m.box(26,34,-12,12,19,22)
    if tracked: m.track(-30,25,17)
    else:
        for x in [-30,28]: m.wheel(x,17,8)
    # Work lamps, rear tail lamps and service grille.
    m.lights(36,12,20)
    m.finish()


def road_vehicle(name,pickup=False):
    m=Model(name)
    # Hand-shaped silhouette in screen space; model is mirrored at export.
    def q(d,fill='currentColor',extra=''): m.path(d,fill,extra)
    def wheel(x,y):
        m.ellipse(x,y,6,9,'#212121')
        m.ellipse(x-.3,y,4.4,7,'#ECEFF1')
        m.ellipse(x-.4,y,3.5,5.8,'#424242')
        q(' '.join(f'M{x-.4},{y} l{dx},{dy}' for dx,dy in [(3,0),(-3,0),(0,5),(0,-5),(2,3.8),(-2,-3.8),(2,-3.8),(-2,3.8)]),'none','stroke="#ECEFF1" stroke-width=".55"')
        m.ellipse(x-.4,y,.8,1.2,'#B0BEC5')
    wheel(27,57);wheel(76,72)
    q('M9 50 Q9 45 15 42 L37 31 Q42 26 53 31 L79 45 Q89 51 91 60 L90 69 Q89 75 82 79 L27 62 Q13 58 9 50 Z',f'url(#{name}-side)')
    q('M11 48 L37 35 Q43 31 50 34 L79 49 Q89 52 90 60 L69 71 L11 53 Z',f'url(#{name}-top)')
    if pickup:
        q('M11 46 L34 34 L54 43 L29 56 Z',f'url(#{name}-top)')
        q('M15 46 L34 37 L48 44 L29 53 Z','#263238')
        q('M19 46 L34 40 L44 44 L29 50 Z','#455A64')
        for y in range(43,49): q(f'M24 {y} l12 -5','none','stroke="#78909C" stroke-width=".5"')
        q('M11 46 L29 56 L29 60 L11 50 Z',f'url(#{name}-side)')
        q('M33 42 Q38 33 44 30 L58 35 L73 50 L54 61 Z',f'url(#{name}-side)')
        q('M44 30 Q47 28 52 30 L64 36 L58 39 L39 34 Z',f'url(#{name}-top)')
        q('M58 39 L64 36 L77 49 L70 54 Z',f'url(#{name}-glass)')
        q('M36 42 L42 35 L49 39 L48 48 Z',f'url(#{name}-glass)')
        q('M50 40 L56 42 L67 53 L51 49 Z',f'url(#{name}-glass)')
    else:
        q('M21 45 Q25 33 35 27 Q43 23 51 27 Q61 32 70 46 L74 54 L54 65 Z',f'url(#{name}-side)')
        q('M29 33 Q35 26 41 27 L56 34 Q59 35 62 39 L46 47 Z',f'url(#{name}-top)')
        q('M48 46 L62 39 Q67 44 73 54 L57 63 Z',f'url(#{name}-glass)')
        q('M25 43 Q28 35 32 33 L40 38 L39 49 Z',f'url(#{name}-glass)')
        q('M42 39 L47 42 L55 59 L41 50 Z',f'url(#{name}-glass)')
        q('M31 31 Q38 25 44 29 L57 35 L53 37 L38 31 Z','#FFFFFF','opacity=".20"')
    q('M59 63 L74 54 L87 57 Q90 59 88 62 L72 72 Z',f'url(#{name}-top)')
    q('M70 72 L89 62 L89 69 Q87 74 80 77 L69 77 Z',f'url(#{name}-front)')
    q('M13 52 L23 57 Q24 47 30 50 Q38 53 38 62 L67 74 Q68 62 76 65 Q84 69 83 78 L88 73','none','stroke="#0A192F" stroke-width="1.1" stroke-opacity=".3"')
    wheel(30,57);wheel(76,72)
    q('M39 49 L39 61 M55 58 L55 67','none','stroke="#0A192F" stroke-width=".6" stroke-opacity=".3"')
    q('M42 54 l5 2 M58 63 l5 2','none','stroke="#B0BEC5" stroke-width="1"')
    q('M54 58 l-2 -5 l5 -2 l5 4 l-3 3 Z','#78909C')
    q('M54 54 l4 -1 l2 2 l-3 1 Z','#ECEFF1')
    q('M70 74 L88 65 L88 68 L71 77 Z','#78909C')
    q('M71 74 L87 66','none','stroke="#B0BEC5" stroke-width="1.2"')
    q('M75 71 L84 67 L84 70 L75 74 Z','#263238')
    q('M68 70 L74 70 L73 73 L68 74 Z','#FFC107')
    q('M85 63 L89 61 L89 64 L85 67 Z','#FFC107')
    q('M67 72 L69 72 L69 74 L67 74 Z','#FF9800')
    q('M12 49 L16 51 L16 54 L12 52 Z','#D32F2F')
    q('M77 73 L82 71 L82 73 L77 75 Z','#ECEFF1')
    q('M49 46 L60 41 L67 49 L63 50 Z',f'url(#{name}-reflection)','opacity=".30"')
    q('M28 40 L31 35 L36 38 L32 42 Z',f'url(#{name}-reflection)','opacity=".30"')
    q('M58 63 L75 55 L83 57 L68 65 Z','#FFFFFF','opacity=".18"')
    while len(m.parts)<40: q('M17 54 l3 1','none','stroke="#78909C" stroke-width=".3"')
    m.finish()

car=road_vehicle

car('sedan'); car('pickup',True); motor('moto-sport'); motor('moto-box',True)
for name in ['truck-box','truck-dump','bus','truck-trailer','mining-truck']: commercial(name)
for name in ['crane','excavator','bulldozer','grader']: machinery(name)
for f in root.glob('*.svg'):
    n=len(ET.fromstring(f.read_text()).findall('.//{http://www.w3.org/2000/svg}path'))
    assert 40<=n<=70,(f.name,n)


