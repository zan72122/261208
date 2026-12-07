"""Pose library for the hamster sprites. Every pose faces right (+x)."""
import math

TAU = math.pi * 2


def sit(**kw):
    p = dict()
    p.update(kw)
    return p


def run(ph, fast=False):
    """Half-bound gallop. ph in [0,1)."""
    a = TAU * ph
    c = math.cos(a)
    s = math.sin(a)
    flex = 0.55 * (0.5 - 0.5 * c)          # 0 extended (ph=0) .. gathered (ph=.5)
    amp = 0.95
    return dict(
        stretch=1.10 - 0.16 * flex, squash=0.92, flex=flex,
        by=1.62 + 0.22 * max(0.0, math.sin(a + 0.6)),
        bpitch=0.10 * math.sin(a + 1.2) - 0.05,
        hpitch=-0.18 - 0.10 * math.sin(a), hfwd=0.10,
        ear_back=0.55,
        flL=amp * math.sin(a + 0.25), flR=amp * math.sin(a + 0.55),
        fliftL=0.25 * max(0.0, math.cos(a + 0.25)), fliftR=0.25 * max(0.0, math.cos(a + 0.55)),
        hlL=-amp * math.sin(a - 0.15) * 0.9, hlR=-amp * math.sin(a + 0.15) * 0.9,
        hliftL=0.30 * max(0.0, -math.cos(a - 0.15)), hliftR=0.30 * max(0.0, -math.cos(a + 0.15)),
        tail=0.3,
    )


def runfast(ph):
    """Flat-out gallop: body long and low, head pushed forward, ears flat,
    coat streaming in the wind, fingers and toes spread on the tread."""
    p = run(ph)
    a = TAU * ph
    p.update(
        stretch=p['stretch'] + 0.06, squash=0.88, by=p['by'] - 0.10,
        bpitch=p['bpitch'] - 0.04, hpitch=-0.10 - 0.06 * math.sin(a), hfwd=0.22, hup=-0.06,
        ear_back=1.0, ear_flat=1.0, wind=1.0, flutter=2 * ph, grip=1.0, tail=0.6,
    )
    for k in ('flL', 'flR', 'hlL', 'hlR'):
        p[k] *= 1.08
    return p


def walk(ph):
    a = TAU * ph
    return dict(
        stretch=1.04, squash=0.93, by=1.42 + 0.05 * abs(math.sin(a)),
        bpitch=-0.04, hpitch=-0.22 + 0.04 * math.sin(2 * a), hfwd=0.05,
        flL=0.45 * math.sin(a), flR=0.45 * math.sin(a + math.pi),
        fliftL=0.18 * max(0.0, math.cos(a)), fliftR=0.18 * max(0.0, math.cos(a + math.pi)),
        hlL=0.45 * math.sin(a + math.pi), hlR=0.45 * math.sin(a),
        hliftL=0.18 * max(0.0, math.cos(a + math.pi)), hliftR=0.18 * max(0.0, math.cos(a)),
        ear_back=0.2,
    )


def upright(eye=1.0, look=0.0):
    return dict(upright=1.0, bpitch=1.32, bx=-0.75, by=2.15, stretch=0.98,
                hpitch=-1.12 + look, hfwd=0.05, hup=0.05,
                paws_up=1.0, paw_face=0.15, paw_spread=0.05, eye=eye, tail=-0.2)


def groom(ph):
    a = TAU * ph
    return dict(upright=1.0, bpitch=1.02, bx=-0.55, by=1.95, stretch=0.96,
                hpitch=-1.25 + 0.18 * math.sin(a), hfwd=-0.05, hup=-0.05, hroll=0.05 * math.sin(a),
                paws_up=1.0, paw_face=0.85 + 0.25 * math.sin(a), paw_spread=-0.12, eye=0.15 + 0.25 * max(0, math.sin(a)),
                ear_back=0.35)


def eat(ph, cheek=0.6):
    a = TAU * ph
    return dict(upright=1.0, bpitch=0.95, bx=-0.55, by=1.85, stretch=0.98,
                hpitch=-1.15 + 0.05 * math.sin(a), hfwd=-0.02,
                paws_up=1.0, paw_face=0.55, paw_spread=-0.14, cheek=cheek, mouth=0.4 * max(0, math.sin(a)),
                eye=1.0)


def loaf(eye=0.0, nod=0.0):
    return dict(by=1.08, squash=0.86, widen=1.08, stretch=1.02, bpitch=-0.03,
                hpitch=-0.32 - 0.30 * nod, hfwd=-0.05 - 0.10 * nod, hup=-0.25 - 0.2 * nod,
                eye=eye, ear_back=0.55 + 0.3 * nod, flL=0.35, flR=0.4, hlL=-0.2, hlR=-0.15)


def sleep_curl():
    return dict(by=1.05, squash=0.85, widen=1.1, stretch=0.92, flex=0.6, bpitch=0.05,
                hpitch=-0.95, hfwd=-0.25, hup=-0.55, eye=0.0, ear_back=0.9,
                flL=0.15, flR=0.2, hlL=0.35, hlR=0.3)


def dig(ph):
    a = TAU * ph
    return dict(by=1.22, bpitch=-0.22, stretch=1.03, hpitch=-0.35, hfwd=0.05, hup=-0.15,
                flL=0.55 * math.sin(a), flR=0.55 * math.sin(a + math.pi),
                fliftL=0.3 * max(0.0, math.cos(a)), fliftR=0.3 * max(0.0, math.cos(a + math.pi)),
                hlL=-0.1, hlR=-0.1, ear_back=0.4)


def drink(ph):
    a = TAU * ph
    return dict(upright=1.0, bpitch=1.25, bx=-0.75, by=2.15, stretch=1.0,
                hpitch=-0.55 + 0.04 * math.sin(a), hfwd=0.08, hup=0.08,
                paws_up=1.0, paw_face=0.35, paw_spread=0.08, mouth=0.3 * max(0, math.sin(a)), eye=0.85)


TABLE = {
    'sit': lambda: sit(),
    'sit_half': lambda: sit(eye=0.45),
    'sit_closed': lambda: sit(eye=0.0),
    'sit_look': lambda: sit(hyaw=-0.45, hpitch=0.05),
    'sit_look_closed': lambda: sit(hyaw=-0.45, hpitch=0.05, eye=0.0),
    'sit_sniff': lambda: sit(hpitch=0.28, hup=0.08, hfwd=0.05),
    'up_look': lambda: upright(look=0.0) | dict(hyaw=-0.5),
    'up': lambda: upright(),
    'up_closed': lambda: upright(eye=0.0),
    'loaf_half': lambda: loaf(eye=0.4, nod=0.2),
    'loaf_closed': lambda: loaf(eye=0.0, nod=0.6),
    'curl': sleep_curl,
}
for i in range(8):
    TABLE['run%d' % i] = (lambda i=i: run(i / 8))
for i in range(6):
    TABLE['walk%d' % i] = (lambda i=i: walk(i / 6))
for i in range(4):
    TABLE['groom%d' % i] = (lambda i=i: groom(i / 4))
for i in range(2):
    TABLE['eat%d' % i] = (lambda i=i: eat(i / 2 + 0.25))
for i in range(2):
    TABLE['dig%d' % i] = (lambda i=i: dig(i / 2 + 0.25))
for i in range(8):
    TABLE['runz%d' % i] = (lambda i=i: run(i / 8) | dict(eye=0.42, ear_back=0.75))
for i in range(8):
    TABLE['runfast%d' % i] = (lambda i=i: runfast(i / 8))
    # sleepy run with the lids almost shut (for heavy, slow blinks at dawn)
    TABLE['runzc%d' % i] = (lambda i=i: run(i / 8) | dict(eye=0.06, ear_back=0.75))
# nodding off: lids sink step by step while the head droops (nod5 == loaf_closed)
NOD = [(0.78, 0.0), (0.58, 0.12), (0.40, 0.24), (0.24, 0.36), (0.11, 0.48)]
for i, (e, nd) in enumerate(NOD):
    TABLE['nod%d' % i] = (lambda e=e, nd=nd: loaf(eye=e, nod=nd))
for i in range(2):
    TABLE['drink%d' % i] = (lambda i=i: drink(i / 2 + 0.25))

PREVIEW = ['sit', 'up', 'run0', 'run2', 'run4', 'run6', 'walk0', 'groom0', 'eat0', 'loaf_closed', 'curl', 'dig0']


def get(name):
    return TABLE[name]()
