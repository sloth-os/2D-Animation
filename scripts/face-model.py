"""Turns Google's open face reader (MediaPipe Face Landmarker, Apache-2.0) into plain numbers that src/pose/face-net.ts runs.
   python3 scripts/face-model.py DIR_WITH_TFLITE META.json public/models/face    (needs the packages tflite and numpy)"""
import json, sys, numpy as np, tflite
from tflite import BuiltinOperator as B
src, meta, out = sys.argv[1:4]; NAMES = {v: k for k, v in vars(B).items() if not k.startswith('_')}
TYPES = {0: np.float32, 1: np.float16, 2: np.int32, 4: np.int64, 9: np.int8}; blob = bytearray(); nets = {}
def options(o, cls): q = cls(); t = o.BuiltinOptions(); q.Init(t.Bytes, t.Pos); return q
for key, name in (('find', 'face_detector'), ('points', 'face_landmarks_detector'), ('shapes', 'face_blendshapes')):
    m = tflite.Model.GetRootAsModel(open(f'{src}/{name}.tflite', 'rb').read(), 0); g = m.Subgraphs(0); data = {}; ops = []; used = {}
    for i in range(g.TensorsLength()):
        t = g.Tensors(i); b = m.Buffers(t.Buffer()).DataAsNumpy()
        if not isinstance(b, int) and len(b): data[i] = np.frombuffer(b.tobytes(), TYPES[t.Type()]).reshape(t.ShapeAsNumpy() if t.ShapeLength() else ())
    def keep(i, turn=None):
        a = data[i]; k = f'{i}{"t" if turn else ""}'
        if k not in used:
            a = np.transpose(a, turn) if turn else a; used[k] = {'at': len(blob) // 2, 'shape': list(a.shape)}; blob.extend(a.astype(np.float16).tobytes())
        return k
    for i in range(g.OperatorsLength()):
        o = g.Operators(i); c = m.OperatorCodes(o.OpcodeIndex()); t = NAMES[max(c.BuiltinCode(), c.DeprecatedBuiltinCode())]; ins = [int(x) for x in o.InputsAsNumpy()]; res = int(o.OutputsAsNumpy()[0]); q = {'t': t, 'out': res}
        if t == 'DEQUANTIZE' and ins[0] in data: data[res] = data[ins[0]]; continue
        if t in ('CONV_2D', 'DEPTHWISE_CONV_2D'):
            p = options(o, tflite.Conv2DOptions if t == 'CONV_2D' else tflite.DepthwiseConv2DOptions); q.update(a=ins[0], w=keep(ins[1], (1, 2, 3, 0) if t == 'CONV_2D' else (1, 2, 3, 0)), b=keep(ins[2]) if len(ins) > 2 and ins[2] >= 0 else None, step=[p.StrideH(), p.StrideW()], pad='same' if p.Padding() == 0 else 'valid', then=int(p.FusedActivationFunction()))
        elif t == 'MAX_POOL_2D': p = options(o, tflite.Pool2DOptions); q.update(a=ins[0], size=[p.FilterHeight(), p.FilterWidth()], step=[p.StrideH(), p.StrideW()], pad='same' if p.Padding() == 0 else 'valid')
        elif t == 'PAD': q.update(a=ins[0], by=data[ins[1]].tolist())
        elif t in ('RESHAPE', 'TRANSPOSE'): q.update(a=ins[0], to=[int(x) for x in (data[ins[1]] if len(ins) > 1 and ins[1] in data else g.Tensors(res).ShapeAsNumpy())])
        elif t in ('MEAN', 'SUM'): p = options(o, tflite.ReducerOptions); q.update(a=ins[0], axis=np.atleast_1d(data[ins[1]]).tolist(), keep=bool(p.KeepDims()))
        elif t == 'STRIDED_SLICE': p = options(o, tflite.StridedSliceOptions); q.update(a=ins[0], begin=data[ins[1]].tolist(), end=data[ins[2]].tolist(), step=data[ins[3]].tolist(), masks=[p.BeginMask(), p.EndMask(), p.EllipsisMask(), p.NewAxisMask(), p.ShrinkAxisMask()])
        elif t == 'CONCATENATION': p = options(o, tflite.ConcatenationOptions); q.update(all=[keep(x) if x in data else x for x in ins], axis=int(p.Axis()))
        elif t == 'PRELU': q.update(a=ins[0], w=keep(ins[1]))
        else: q.update(a=keep(ins[0]) if ins[0] in data else ins[0], **({'b': keep(ins[1]) if ins[1] in data else ins[1]} if len(ins) > 1 else {}))
        ops.append(q)
    nets[key] = {'in': int(g.InputsAsNumpy()[0]), 'out': [int(x) for x in g.OutputsAsNumpy()], 'ops': ops, 'data': used}
json.dump({'from': 'MediaPipe Face Landmarker by Google, Apache-2.0', **json.load(open(meta)), 'nets': nets}, open(out + '.json', 'w'), separators=(',', ':')); open(out + '.bin', 'wb').write(blob); print(len(blob))
