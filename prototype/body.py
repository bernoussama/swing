"""Build Kai's full MakeHuman body before the game cuts away the jacket area."""
import json
import sys
from pathlib import Path

import numpy as np

here = Path(__file__).resolve().parent
scripts = here.parent / 'scripts'
sys.path.insert(0, str(scripts))
import person

person.DATA = sys.argv[1]
kai = json.loads((scripts / 'people/kai.json').read_text())
vertices, _, faces, _, groups = person.build(kai['macro'], kai['targets'].items())
body = [f for f, g in zip(faces, groups) if g == 'body']
used, triangles = np.unique([[f[0], f[i], f[i+1]] for f in body
                             for i in range(1, len(f)-1)], return_inverse=True)
triangles = triangles.reshape(-1, 3)
vertices[:, 1] -= vertices[used, 1].min()
points = vertices[used].astype('<f4')
normals = np.zeros_like(points)
a, b, c = points[triangles.T]
for col in triangles.T:
    np.add.at(normals, col, np.cross(b-a, c-a))
normals /= np.maximum(1e-10, np.linalg.norm(normals, axis=1, keepdims=True))

# Keep native joint positions. Identity bind rotations make the pose axes Y-up, Z-forward.
joints = person.joints(vertices)
names = list(person.MAP)
nodes = [dict(mesh=0, skin=0)]
inverse = np.tile(np.eye(4, dtype='<f4'), (len(names), 1, 1))
weights = np.zeros((len(vertices), len(names)))
skin = person.skin()
for i, name in enumerate(names):
    pos, _, parent = joints[name]
    local = pos - joints[parent][0] if parent else pos
    children = [k+1 for k, child in enumerate(names) if joints[child][2] == name]
    node = dict(name=person.MAP[name], translation=local.tolist())
    if children:
        node['children'] = children
    nodes.append(node)
    inverse[i, 3, :3] = -pos
    for vertex, weight in skin.get(name, []):
        weights[vertex, i] += weight

indices = np.argsort(-weights[used], axis=1)[:, :4].astype('<u2')
values = np.take_along_axis(weights[used], indices, axis=1)
assert np.all(values.sum(axis=1) > 0)
values /= values.sum(axis=1, keepdims=True)
rig = dict(asset=dict(version='2.0'), scene=0, scenes=[dict(nodes=[0, 1])], nodes=nodes,
           skins=[dict(joints=list(range(1, len(nodes))), inverseBindMatrices=0)],
           bufferViews=[dict(buffer=0, byteLength=inverse.nbytes)],
           accessors=[dict(bufferView=0, type='MAT4', componentType=5126, count=len(names))])
person.write(rig, inverse.tobytes(), here / 'body.glb', points, normals, indices,
             values.astype('<f4'), triangles, kai['grey'])
print(len(points), 'vertices,', len(triangles), 'triangles,', len(names), 'bones')
