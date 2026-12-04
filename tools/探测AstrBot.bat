@echo off
chcp 65001 >nul
title AstrBot Probe
setlocal

set "B65=%TEMP%\astrbot-probe.b64"
set "PS1=%TEMP%\astrbot-probe.ps1"
if exist "%B65%" del "%B65%" >nul 2>&1
if exist "%PS1%" del "%PS1%" >nul 2>&1

echo.
echo   AstrBot probe - checking what its OpenAPI can do
echo   (needs AstrBot running, WebUI at http://127.0.0.1:6185)
echo.
>>"%B65%" echo 77u/IyBBc3RyQm90IOiDveWKm+aOoua1iwojID09PT09PT09PT09PT09PT09PT09PT09PT09PT09
>>"%B65%" echo PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PQojIOebrueahO+8muaQnua4healmiBBc3Ry
>>"%B65%" echo Qm90IOeahCBPcGVuQVBJIOWIsOW6leaUtuS4jeaUtumZhOS7tu+8iOWbvueJhyAvIOaWh+aho++8
>>"%B65%" echo ie+8jAojICAgICAgIOS7peWPiuacieayoeacieWIq+eahOaOpeWPo+iDveW5sui/meS6i+OAggoj
>>"%B65%" echo CgokRXJyb3JBY3Rpb25QcmVmZXJlbmNlID0gIkNvbnRpbnVlIgokaGVyZSA9IFtFbnZpcm9ubWVu
>>"%B65%" echo dF06OkdldEZvbGRlclBhdGgoIkRlc2t0b3AiKQokb3V0ICA9IEpvaW4tUGF0aCAkaGVyZSAiYXN0
>>"%B65%" echo cmJvdC3mjqLmtYvnu5PmnpwudHh0IgokYnVmICA9IE5ldy1PYmplY3QgU3lzdGVtLkNvbGxlY3Rp
>>"%B65%" echo b25zLkdlbmVyaWMuTGlzdFtzdHJpbmddCgpmdW5jdGlvbiBXKCRzKSB7CiAgICAkYnVmLkFkZChb
>>"%B65%" echo c3RyaW5nXSRzKSB8IE91dC1OdWxsCiAgICBXcml0ZS1Ib3N0ICRzCn0KClcgIkFzdHJCb3Qg6IO9
>>"%B65%" echo 5Yqb5o6i5rWLIgpXICgiPSIgKiA1OCkKVyAi5pe26Ze077yaJChHZXQtRGF0ZSAtRm9ybWF0ICd5
>>"%B65%" echo eXl5LU1NLWRkIEhIOm1tOnNzJykiClcgIuiEmuacrOS9jee9ru+8miRoZXJlIgpXICIiCgojIC0t
>>"%B65%" echo LS0tLS0tLS0gMS4g56uv5Y+jIC0tLS0tLS0tLS0KVyAiWzFdIOerr+WPoyA2MTg1IgokYWxpdmUg
>>"%B65%" echo PSAkZmFsc2UKdHJ5IHsKICAgICR0ID0gVGVzdC1OZXRDb25uZWN0aW9uIC1Db21wdXRlck5hbWUg
>>"%B65%" echo MTI3LjAuMC4xIC1Qb3J0IDYxODUgLVdhcm5pbmdBY3Rpb24gU2lsZW50bHlDb250aW51ZQogICAg
>>"%B65%" echo JGFsaXZlID0gW2Jvb2xdJHQuVGNwVGVzdFN1Y2NlZWRlZAp9IGNhdGNoIHsgfQppZiAoJGFsaXZl
>>"%B65%" echo KSB7CiAgICBXICIgICAg6YCa5LqGIgp9IGVsc2UgewogICAgVyAiICAgIOS4jemAmiDigJTigJQg
>>"%B65%" echo QXN0ckJvdCDmsqHlnKjot5HvvIzmiJbogIXkuI3lnKjov5nlj7DmnLrlmajkuIoiCiAgICBXICIi
>>"%B65%" echo CiAgICBXICLlhYjlkK/liqggQXN0ckJvdCDlho3ot5Hov5nkuKrohJrmnKzjgILlkK/liqjmlrnl
>>"%B65%" echo vI/nnIvkvaDnmoToo4Xms5XvvJoiCiAgICBXICIgIMK3IOacieWQr+WKqOWZqOeahOivneWPjOWH
>>"%B65%" echo u+WQr+WKqOWZqOeahCBleGUiCiAgICBXICIgIMK3IOWRveS7pOihjO+8muWIsCBBc3RyQm90IOeb
>>"%B65%" echo ruW9leS4i+i3kSAgcHl0aG9uIG1haW4ucHkgIOaIliAgdXYgcnVuIG1haW4ucHkiCiAgICBXICIg
>>"%B65%" echo IMK3IERvY2tlcu+8mmRvY2tlciBzdGFydCBhc3RyYm90IgogICAgVyAiIgogICAgVyAi562JIFdl
>>"%B65%" echo YlVJIOiDveaJk+W8gO+8iOa1j+iniOWZqOiuv+mXriBodHRwOi8vMTI3LjAuMC4xOjYxODXvvInl
>>"%B65%" echo ho3ot5HkuIDmrKHjgIIiCiAgICAkYnVmIC1qb2luICJgcmBuIiB8IE91dC1GaWxlIC1GaWxlUGF0
>>"%B65%" echo aCAkb3V0IC1FbmNvZGluZyBVVEY4CiAgICBXcml0ZS1Ib3N0ICIiCiAgICBXcml0ZS1Ib3N0ICLn
>>"%B65%" echo u5Pmnpzlt7LlhpnliLDvvJokb3V0IiAtRm9yZWdyb3VuZENvbG9yIFllbGxvdwogICAgUmVhZC1I
>>"%B65%" echo b3N0ICLmjInlm57ovablhbPpl60iCiAgICBleGl0Cn0KCiMgLS0tLS0tLS0tLSAyLiDpppbpobUg
>>"%B65%" echo LS0tLS0tLS0tLQpXICIiClcgIlsyXSBXZWJVSSDpppbpobUiCnRyeSB7CiAgICAkciA9IEludm9r
>>"%B65%" echo ZS1XZWJSZXF1ZXN0ICJodHRwOi8vMTI3LjAuMC4xOjYxODUvIiAtVGltZW91dFNlYyA4IC1Vc2VC
>>"%B65%" echo YXNpY1BhcnNpbmcKICAgIFcgIiAgICBIVFRQICQoJHIuU3RhdHVzQ29kZSkgICQoJHIuUmF3Q29u
>>"%B65%" echo dGVudExlbmd0aCkg5a2X6IqCIgp9IGNhdGNoIHsKICAgIFcgIiAgICDlpLHotKXvvJokKCRfLkV4
>>"%B65%" echo Y2VwdGlvbi5NZXNzYWdlKSIKfQoKIyAtLS0tLS0tLS0tIDMuIE9wZW5BUEkg5paH5qGjIC0tLS0t
>>"%B65%" echo LS0tLS0KVyAiIgpXICJbM10g5om+IE9wZW5BUEkg5paH5qGjIgokc3BlYyA9ICRudWxsCiRzcGVj
>>"%B65%" echo UGF0aCA9ICIiCmZvcmVhY2ggKCRwIGluIEAoIi9hcGkvb3BlbmFwaS5qc29uIiwgIi9vcGVuYXBp
>>"%B65%" echo Lmpzb24iLCAiL2FwaS92MS9vcGVuYXBpLmpzb24iLCAiL29wZW5hcGkueWFtbCIpKSB7CiAgICB0
>>"%B65%" echo cnkgewogICAgICAgICRyID0gSW52b2tlLVdlYlJlcXVlc3QgImh0dHA6Ly8xMjcuMC4wLjE6NjE4
>>"%B65%" echo NSRwIiAtVGltZW91dFNlYyA4IC1Vc2VCYXNpY1BhcnNpbmcKICAgICAgICBXICgiICAgIHswLC0y
>>"%B65%" echo NH0gSFRUUCB7MX0gIHsyfSDlrZfoioIiIC1mICRwLCAkci5TdGF0dXNDb2RlLCAkci5SYXdDb250
>>"%B65%" echo ZW50TGVuZ3RoKQogICAgICAgIGlmICgkci5TdGF0dXNDb2RlIC1lcSAyMDAgLWFuZCAkcCAtbGlr
>>"%B65%" echo ZSAiKi5qc29uIiAtYW5kIC1ub3QgJHNwZWMpIHsKICAgICAgICAgICAgdHJ5IHsgJHNwZWMgPSAk
>>"%B65%" echo ci5Db250ZW50IHwgQ29udmVydEZyb20tSnNvbjsgJHNwZWNQYXRoID0gJHAgfSBjYXRjaCB7IFcg
>>"%B65%" echo IiAgICAgIO+8iOS4jeaYr+WQiOazlSBKU09O77yJIiB9CiAgICAgICAgfQogICAgfSBjYXRjaCB7
>>"%B65%" echo CiAgICAgICAgVyAoIiAgICB7MCwtMjR9IOWksei0pSIgLWYgJHApCiAgICB9Cn0KCmlmICgtbm90
>>"%B65%" echo ICRzcGVjKSB7CiAgICBXICIiCiAgICBXICIgICAg5rKh5ou/5YiwIE9wZW5BUEkg5paH5qGj44CC
>>"%B65%" echo 6YKj5bCx5ZyoIFdlYlVJIOmHjOaJi+WKqOeci++8miIKICAgIFcgIiAgICDorr7nva4g4oaSIE9w
>>"%B65%" echo ZW5BUEkg4oaSIOW6lOivpeacieaOpeWPo+ivtOaYjumhte+8jOaKiumCo+S4gOmhteaIquWbvuWP
>>"%B65%" echo kei/h+adpeS5n+ihjOOAgiIKfSBlbHNlIHsKICAgIFcgIiIKICAgIFcgIiAgICBbMy4xXSDniYjm
>>"%B65%" echo nKzvvJokKCRzcGVjLmluZm8udmVyc2lvbikgICDmoIfpopjvvJokKCRzcGVjLmluZm8udGl0bGUp
>>"%B65%" echo IgoKICAgIFcgIiIKICAgIFcgIiAgICBbMy4yXSDmiYDmnInmjqXlj6MiCiAgICAkcGF0aE5hbWVz
>>"%B65%" echo ID0gQCgpCiAgICBpZiAoJHNwZWMucGF0aHMpIHsKICAgICAgICAkcGF0aE5hbWVzID0gJHNwZWMu
>>"%B65%" echo cGF0aHMuUFNPYmplY3QuUHJvcGVydGllcy5OYW1lCiAgICAgICAgZm9yZWFjaCAoJG4gaW4gJHBh
>>"%B65%" echo dGhOYW1lcykgewogICAgICAgICAgICAkbWV0aG9kcyA9ICRzcGVjLnBhdGhzLiRuLlBTT2JqZWN0
>>"%B65%" echo LlByb3BlcnRpZXMuTmFtZSAtam9pbiAiLyIKICAgICAgICAgICAgVyAoIiAgICAgIHswLC00Mn0g
>>"%B65%" echo ezF9IiAtZiAkbiwgJG1ldGhvZHMuVG9VcHBlcigpKQogICAgICAgIH0KICAgIH0KCiAgICBXICIi
>>"%B65%" echo CiAgICBXICIgICAgWzMuM10g5ZKM6ZmE5Lu25pyJ5YWz55qE5o6l5Y+jIgogICAgJGhpdHMgPSAk
>>"%B65%" echo cGF0aE5hbWVzIHwgV2hlcmUtT2JqZWN0IHsgJF8gLW1hdGNoICJmaWxlfHVwbG9hZHxpbWFnZXxh
>>"%B65%" echo dHRhY2h8bWVkaWF8bXVsdGlwYXJ0IiB9CiAgICBpZiAoJGhpdHMpIHsgJGhpdHMgfCBGb3JFYWNo
>>"%B65%" echo LU9iamVjdCB7IFcgIiAgICAgICRfIiB9IH0KICAgIGVsc2UgeyBXICIgICAgICDkuIDkuKrpg73m
>>"%B65%" echo sqHmnIkiIH0KCiAgICBXICIiCiAgICBXICIgICAgWzMuNF0gL2FwaS92MS9jaGF0IOaUtuS7gOS5
>>"%B65%" echo iOWPguaVsCIKICAgICRjaGF0ID0gJG51bGwKICAgIGlmICgkc3BlYy5wYXRocyAtYW5kICRzcGVj
>>"%B65%" echo LnBhdGhzLiIvYXBpL3YxL2NoYXQiKSB7ICRjaGF0ID0gJHNwZWMucGF0aHMuIi9hcGkvdjEvY2hh
>>"%B65%" echo dCIgfQogICAgaWYgKCRjaGF0IC1hbmQgJGNoYXQucG9zdCAtYW5kICRjaGF0LnBvc3QucmVxdWVz
>>"%B65%" echo dEJvZHkpIHsKICAgICAgICAkY29udGVudCA9ICRjaGF0LnBvc3QucmVxdWVzdEJvZHkuY29udGVu
>>"%B65%" echo dAogICAgICAgICRrZXlzID0gJGNvbnRlbnQuUFNPYmplY3QuUHJvcGVydGllcy5OYW1lCiAgICAg
>>"%B65%" echo ICAgVyAiICAgICAg6K+35rGC5L2T57G75Z6L77yaJCgka2V5cyAtam9pbiAnLCAnKSIKICAgICAg
>>"%B65%" echo ICBmb3JlYWNoICgkayBpbiAka2V5cykgewogICAgICAgICAgICAkc2NoZW1hID0gJGNvbnRlbnQu
>>"%B65%" echo JGsuc2NoZW1hCiAgICAgICAgICAgIGlmICgkc2NoZW1hLnByb3BlcnRpZXMpIHsKICAgICAgICAg
>>"%B65%" echo ICAgICAgIGZvcmVhY2ggKCRwcm9wIGluICRzY2hlbWEucHJvcGVydGllcy5QU09iamVjdC5Qcm9w
>>"%B65%" echo ZXJ0aWVzKSB7CiAgICAgICAgICAgICAgICAgICAgJHQgPSAkcHJvcC5WYWx1ZS50eXBlCiAgICAg
>>"%B65%" echo ICAgICAgICAgICAgICAgaWYgKCRwcm9wLlZhbHVlLml0ZW1zKSB7ICR0ID0gImFycmF5PCIgKyAk
>>"%B65%" echo cHJvcC5WYWx1ZS5pdGVtcy50eXBlICsgIj4iIH0KICAgICAgICAgICAgICAgICAgICAkbm90ZSA9
>>"%B65%" echo ICIiCiAgICAgICAgICAgICAgICAgICAgaWYgKCRwcm9wLlZhbHVlLmRlc2NyaXB0aW9uKSB7ICRu
>>"%B65%" echo b3RlID0gIiAgLy8gIiArICRwcm9wLlZhbHVlLmRlc2NyaXB0aW9uIH0KICAgICAgICAgICAgICAg
>>"%B65%" echo ICAgICBXICgiICAgICAgICB7MCwtMTZ9IHsxfXsyfSIgLWYgJHByb3AuTmFtZSwgJHQsICRub3Rl
>>"%B65%" echo KQogICAgICAgICAgICAgICAgfQogICAgICAgICAgICB9IGVsc2VpZiAoJHNjaGVtYS4nJHJlZicp
>>"%B65%" echo IHsKICAgICAgICAgICAgICAgIFcgIiAgICAgICAg77yIc2NoZW1hIOaYr+W8leeUqO+8miQoJHNj
>>"%B65%" echo aGVtYS4nJHJlZicp77yM5bGV5byA6KaB5Y+m5p+l77yJIgogICAgICAgICAgICB9CiAgICAgICAg
>>"%B65%" echo fQogICAgICAgICRyZXF1aXJlZCA9ICRjaGF0LnBvc3QucmVxdWVzdEJvZHkuY29udGVudC4kKCRr
>>"%B65%" echo ZXlzWzBdKS5zY2hlbWEucmVxdWlyZWQKICAgICAgICBpZiAoJHJlcXVpcmVkKSB7IFcgIiAgICAg
>>"%B65%" echo IOW/heWhq++8miQoJHJlcXVpcmVkIC1qb2luICcsICcpIiB9CiAgICB9IGVsc2UgewogICAgICAg
>>"%B65%" echo IFcgIiAgICAgIOayoeaciSAvYXBpL3YxL2NoYXTvvIzmiJbogIXlroPkuI3mlLYgSlNPTiDor7fm
>>"%B65%" echo sYLkvZMiCiAgICB9Cn0KCiMgLS0tLS0tLS0tLSA0LiDniYjmnKzmjqXlj6MgLS0tLS0tLS0tLQpX
>>"%B65%" echo ICIiClcgIls0XSDniYjmnKzkv6Hmga8iCmZvcmVhY2ggKCRwIGluIEAoIi9hcGkvdmVyc2lvbiIs
>>"%B65%" echo ICIvYXBpL3YxL3ZlcnNpb24iLCAiL2FwaS9zdGF0dXMiLCAiL2FwaS92MS9zdGF0dXMiKSkgewog
>>"%B65%" echo ICAgdHJ5IHsKICAgICAgICAkciA9IEludm9rZS1XZWJSZXF1ZXN0ICJodHRwOi8vMTI3LjAuMC4x
>>"%B65%" echo OjYxODUkcCIgLVRpbWVvdXRTZWMgNiAtVXNlQmFzaWNQYXJzaW5nCiAgICAgICAgJGJvZHkgPSAk
>>"%B65%" echo ci5Db250ZW50CiAgICAgICAgaWYgKCRib2R5Lkxlbmd0aCAtZ3QgMjAwKSB7ICRib2R5ID0gJGJv
>>"%B65%" echo ZHkuU3Vic3RyaW5nKDAsIDIwMCkgKyAi4oCmIiB9CiAgICAgICAgVyAoIiAgICB7MCwtMjB9IHsx
>>"%B65%" echo fSIgLWYgJHAsICRib2R5KQogICAgfSBjYXRjaCB7IH0KfQoKIyAtLS0tLS0tLS0tIDUuIOiQveeb
>>"%B65%" echo mCAtLS0tLS0tLS0tClcgIiIKVyAoIj0iICogNTgpClcgIuWujOaIkOOAguaKiuWQjOebruW9leS4
>>"%B65%" echo i+eahCBhc3RyYm90LeaOoua1i+e7k+aenC50eHQg5Y+R57uZIERTSCDlsLHooYzjgIIiCgokYnVm
>>"%B65%" echo IC1qb2luICJgcmBuIiB8IE91dC1GaWxlIC1GaWxlUGF0aCAkb3V0IC1FbmNvZGluZyBVVEY4Cldy
>>"%B65%" echo aXRlLUhvc3QgIiIKV3JpdGUtSG9zdCAi57uT5p6c5bey5YaZ5Yiw77yaJG91dCIgLUZvcmVncm91
>>"%B65%" echo bmRDb2xvciBHcmVlbgpSZWFkLUhvc3QgIuaMieWbnui9puWFs+mXrSIK

certutil -decode "%B65%" "%PS1%" >nul 2>&1
if not exist "%PS1%" (
  echo.
  echo   [FAIL] could not unpack the script.
  echo   Tell DSH this happened.
  pause
  exit /b 1
)

powershell -NoProfile -ExecutionPolicy Bypass -File "%PS1%"
set "RC=%ERRORLEVEL%"

if exist "%B65%" del "%B65%" >nul 2>&1
if exist "%PS1%" del "%PS1%" >nul 2>&1

echo.
echo   finished, exit code %RC%
pause
exit /b
