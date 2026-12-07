"""Bundle manifest + layout into assets/data.js (works from file:// too)."""
import json, os
HERE = os.path.dirname(os.path.abspath(__file__))
A = os.path.join(HERE, '..', 'assets')
data = dict(ham=json.load(open(os.path.join(A, 'ham', 'manifest.json'))),
            layout=json.load(open(os.path.join(A, 'layout.json'))))
open(os.path.join(A, 'data.js'), 'w').write('window.H01_DATA = ' + json.dumps(data, separators=(',', ':')) + ';\n')
print('data.js', os.path.getsize(os.path.join(A, 'data.js')))
