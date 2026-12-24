import { createHash } from 'node:crypto'

export function measure(content:string, truncated:boolean, comparisonText=content) {
  let ascii=0, cjk=0, otherChars=0
  for (const c of content) {
    if (c.charCodeAt(0)<128) ascii++
    else if ((c>='\u4e00' && c<='\u9fff') || /[\p{Script=Han}\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(c)) cjk++
    else otherChars++
  }
  return {
    chars:ascii+cjk+otherChars, estimate:Math.ceil((ascii*3+cjk*8)/12), otherChars,truncated,
    fingerprint:truncated ? undefined : createHash('sha256').update(comparisonText,'utf16le').digest('hex')
  }
}

