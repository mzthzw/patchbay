// The mark of a kind of step, as the picture draws it.
import { memo } from "react";
import { GLYPH } from "../../../../src/path/marks.ts";
import type { Kind } from "../../../../src/path/types.ts";
export const Mark_ = memo(function Mark_({ kind }: { kind: Kind }) { const g = GLYPH[kind]; return <svg className="st-mark" width={30} height={30} viewBox="-15 -15 30 30" aria-hidden><circle r="13.250" />{g.line && <path d={g.line} transform="scale(.82)" />}{g.fill && <path className="st-fill" d={g.fill} transform="scale(.82)" />}</svg>; });
