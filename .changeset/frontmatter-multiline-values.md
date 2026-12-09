---
'harness-score': patch
---

Frontmatter values that wrap onto indented lines are now read in full. A skill or subagent `description:` that started on the line after the key read as empty, so SKL-02 and AGT-02 reported it missing, and one that wrapped after a few words was cut to its first line, which could fail SKL-04's 40-character bar. The parser reads indented continuations in plain and quoted values and excludes YAML comments outside the value. A key followed by a list or a nested map still reads as empty.

Thanks to [@JYunth](https://github.com/JYunth) for contributing this change.
