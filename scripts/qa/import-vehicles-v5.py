"""Import the supplied pack without modifying path geometry. Run with pack/svg path."""
from pathlib import Path
import hashlib, json, re, sys, xml.etree.ElementTree as ET

root = Path(__file__).resolve().parents[2]
source = Path(sys.argv[1]).resolve()
destination = root / 'src/resources/icons/vehicles/v3'
destination.mkdir(exist_ok=True)
names = ['sedan', 'pickup', 'moto-sport', 'moto-box', 'truck-box', 'truck-dump',
         'bus', 'truck-trailer', 'crane', 'excavator', 'bulldozer', 'grader',
         'mining-truck', 'van', 'ambulance', 'tractor', 'scooter', 'suv', 'tanker']
ns = '{http://www.w3.org/2000/svg}'
manifest = []
for i, name in enumerate(names, 1):
    files = list(source.glob(f'{i:02d}-*.svg'))
    assert len(files) == 1, (i, files)
    file = files[0]
    original = file.read_text(encoding='utf-8')
    svg = ET.fromstring(original)
    assert not svg.findall(f'.//{ns}image'), file.name
    assert not re.search(r'<script|<foreignObject|(?:href|src)\s*=\s*["\x27](?:https?:|data:)', original, re.I), file.name
    assert 'id="body"' in original
    base = re.search(r'\.paint-mid\{fill:(#[A-Fa-f0-9]{6})\}', original).group(1)
    x, y, w, h = map(float, svg.attrib['viewBox'].split())
    side = max(w, h)
    content = original.replace('id="body"', 'id="body-fill" fill="currentColor"')
    content = content.replace(f'.paint-mid{{fill:{base}}}', '.paint-mid{fill:currentColor}')
    content = content.replace('<svg ', f'<svg data-body-color="{base}" ', 1)
    content = re.sub(r'viewBox="[^"]+"', f'viewBox="{x-(side-w)/2:g} {y-(side-h)/2:g} {side:g} {side:g}"', content, count=1)
    content = re.sub(r'width="[^"]+" height="[^"]+"', 'width="100" height="100"', content, count=1)
    integrated = ET.fromstring(content)
    assert [p.attrib['d'] for p in svg.iter(ns+'path')] == [p.attrib['d'] for p in integrated.iter(ns+'path')]
    (destination / f'{name}.svg').write_text(content, encoding='utf-8')
    manifest.append({'source': file.name, 'target': f'{name}.svg', 'sha256': hashlib.sha256(file.read_bytes()).hexdigest(),
                     'originalViewBox': svg.attrib['viewBox'], 'paths': len(list(svg.iter(ns+'path'))), 'embeddedImages': 0,
                     'groups': [g.attrib.get('id') for g in svg.iter(ns+'g')], 'active': i <= 13})
(destination / 'pack-manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
print(json.dumps({'imported': len(manifest), 'active': 13, 'unchangedGeometry': True, 'embeddedImages': 0}))
