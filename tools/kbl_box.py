#!/usr/bin/env python3
"""KBL 경기 기록표 검산 도구 (네트워크 접속 없음, 읽고 계산만 함)
python3 kbl_box.py todo  kbl_box_urls.txt 저장된폴더          -> 아직 저장하지 않은 경기 목록
python3 kbl_box.py check kbl_box_urls.txt raw폴더 out폴더 저장된폴더 -> 검산하고 날짜별 문서 생성
python3 kbl_box.py avg   저장된폴더 kbl.json                  -> 선수 평균을 다음 스포츠 기록과 대조
raw/2026-10-03-KCC-LG.txt (날짜-홈-원정) 형식:
Q|A|25|28|22|28|103        원정 쿼터 점수(연장 포함)와 합계
Q|H|20|10|22|16|68
A|Assem Marei|31:20|6-12|0-0|2-4|1|13|8|2|0|3|1|14   이름|시간|FG|3P|FT|OFF|DEF|AST|PF|STL|TO|BLK|PTS
A|TOTAL|200|39-71|11-27|14-21|9|30|27|18|4|8|1|103
"""
import sys,os,json,glob,re
NAMES="""KGC: John Mooney=존 무니;Rashawn Thomas=라숀 토마스;Davon Reed=데이본 리드;Junhyeong Byeon=변준형;Jihoon Park=박지훈;Moon Yoohyun=문유현;Rhenz Abando=렌즈 아반도;Seunghui Han=한승희;Daeheon Lee=이대헌;Mingyo Ku=구민교;Jungwoong Park=박정웅;Seungbin Pyo=표승빈;Il-Young Heo=허일영;Jae-Hyuk Han=한재혁;Chanho Park=박찬호;Jinyoung Kim=김진영;Jun-Hwan Choi=최준환;Se Chang Kim=김세창;Hyunwoo Joo=주현우;Jongkyu Kim=김종규;Joon-Hyung Kim=김준형;Han-Jun Song=송한준
SAM: Kerem Kanter=케렘 칸터;Chris McCullough=크리스 맥컬러;Kwan Hee Lee=이관희;Justin Gutang=저스틴 구탕;Hobin Han=한호빈;Kyutae Lee=이규태;Lee Geun-Hwi=이근휘;Donghyuk Shin=신동혁;Seo-Won Kim=김서원;Seongmo Choi=최성모;Hyun-Min Choi=최현민;Seong-Jo Jeong=정성조;Yeong-Chan Hwang=황영찬;Dong-eon Lim=임동언;Yeo Jun-Hyung=여준형;Sung-Won Yoon=윤성원;Jueon Shim=심주언
SK: Jameel Warney=자밀 워니;Youngjun An=안영준;Isaiah Hicks=아이재아 힉스;Jaehyun Oh=오재현;Daniel Edi=에디 다니엘;Nakhyeon Kim=김낙현;Arvin Tolentino=알빈 톨렌티노;Chan You Ko=고찬유;Hyung Bin Kim=김형빈;Lee Min Seo=이민서;Myung-Jin Kim=김명진;Junbeom Jeon=전준범;Sek-Eun Oh=오세근;Freddy Muteba=프레디;Won-hyuk Choi=최원혁;Bukyung Choi=최부경;Seong-Woo Ahn=안성우
KOGAS: Keve Aluma=케베 알루마;Juyeong Lee=이주영;Guna Ra=라건아;Samjosef Belangel=샘조세프 벨란겔;Min-Gyu Kim=김민규;Woohyeok Yang=양우혁;Jun-Young Park=박준영;Seong-Woo Jeong=정성우;Yl-Jung Kim=김준일;Jeongu Song=송정우;Seungook Choi=최승욱;Hyunwoo Jeon=전현우;Soon-woo Kwon=권순우;Jun Son=손준;Dong-Hyun Woo=우동현;Jae Hyuk Yang=양재혁;Junu Yang=양준우;Gookchan Kim=김국찬;Jun Eun Park=박준은
LG: Archie Goodwin=아치 굿윈;Assem Marei=아셈 마레이;Hongseok Yang=양홍석;Kisang Yu=유기상;Carl Vincent Tamayo=칼 타마요;Junseok Yang=양준석;Wonsang Yun=윤원상;In-Deok Jeong=정인덕;Hyung-Chan Choi=최형찬;Yuchan Son=손유찬;Joonhyung Park=박정현;Min-Goo Jang=장민국;Sanghyeok Han=한상혁;Jeong-Hyeon Lim=임정현;Kwangjin Lee=이광진;Seon-Woo Kim=김선우;Femi Olujobi=올루페미 올루조비
SONO: Johnny O'Bryant=자니 오브라이언트;Scottie James=스카티 제임스;Junghyun Lee=이정현;Karl Kevin Quiambao=케빈 켐바오;Femi Olujobi=올루페미 올루조비;Jaedo Lee=이재도;Nysier Brooks=나지어 브룩스;Seokho Jo=조석호;Dong-Seob Lim=임동섭;Hee-Jae Jeong=정희재;Jin-Yu Kim=김진유;Seungwook Choi=최승욱;Ji-Min Jang=장지민;Jong Ha Park=박종하;Ji Hoon Kang=강지훈;Geun-jun Lee=이근준;Minseok Cha=차민석;Jun-Hyeok So=소준혁;Sung-Hee Woo=우성희;Ji-Won Shin=신지원
DB: Henry Ellenson=헨리 엘런슨;Rayshaun Hammonds=레이션 해먼즈;Ethan Alvano=이선 알바노;Alan Williams=앨런 윌리엄스;Yong Woo Lee=이용우;Yujin Lee=이유진;Hyogeun Jeong=정효근;Sangjae Kang=강상재;Bobae Kim=김보배;Chae Hyung Lee=이채형;Joon-hee Lee=이준희;Yun Ki Lee=이윤기;Junghyun Lee=이정현;Sung-Won Choi=최성원;Song Jae-hwan=송재환;Eun-Hoo Jo=조은후;Jin Park-Bong=박봉진
KCC: Louis King=루이스 킹;Shawn Long=숀 롱;Hoon Heo=허훈;Huh Hun=허웅;Jaeseok Jang=장재석;Ki-Chan Yoon=윤기찬;Donghyun Kim=김동현;Haesol Lee=이해솔;Jin Gwang Choi=최진광;Hun Kim=김훈;Hohyun Lee=이호현;Chanyeong Lee=이찬영;Jeonghyeon Seo=서정현
KT: Paris Bass=패리스 배스;Trey Porter=트레이 포터;Miguel Andre Oczon=미구엘 옥존;Jeonghyeon Moon=문정현;Sungwook Kang=강성욱;Kim Seon-Hyeong=김선형;Seonghyen Jeon=전성현;Yoongi Ha=하윤기;Donggeun Lee=이동근;Chang Young Jung=정창영;Seo Min Su=서민수;Huiwon Han=한희원;Doowon Lee=이두원;Junhwan Kim=김준환;Jiwon Park=박지원;Hyeonseok Lee=이현석;Min-Jae Park=박민재
MOB: Gaige Prim=게이지 프림;Omari Spellman=오마리 스펠맨;Darius Bazley=다리우스 베즐리;Jarrod Jones=제로드 존스;Woosuk Lee=이우석;Seungwoo Kim=김승우;Moobeen Park=박무빈;Myeongjin Seo=서명진;Kyungwon Kim=김경원;Seounghyun Lee=이승현;Gerry Austin Abadiano=제리 아바디아노;Han-Jin Cho=조한진;Jeong Jun Won=정준원;Tae-Wan Kim=김태완;Kang-Mim Choi=최강민;Daeheon Lee=이도헌;Dong Jun Kim=김동준;Byeonghun Bae=배병준;Daegyun Lee=이대균;Du-Jin Kim=김두진"""
M={}
for l in NAMES.strip().split("\n"):
    t,r=l.split(": ",1)
    for x in r.split(";"):
        a,b=x.split("=");M[t,a]=b
def games(p):
    G={}
    for l in open(p,encoding="utf-8"):
        d,h,a,hs,as_,ot,u=l.rstrip("\n").split("|");G[f"{d}-{h}-{a}"]=(d,h,a,int(hs),int(as_),u)
    return G
def saved(d):
    S={}
    for f in glob.glob(os.path.join(d,"**","*"),recursive=True):
        if not os.path.isfile(f):continue
        t=open(f,encoding="utf-8",errors="replace").read()
        try:J=[json.loads(t)]
        except Exception:
            J=[]
            for l in t.split("\n"):
                try:J.append(json.loads(l))
                except Exception:pass
        for j in J:
            if not isinstance(j,dict):continue
            j=j.get("data",j);g=j.get("games") if isinstance(j,dict) else None
            if isinstance(g,dict):S.update(g)
    return S
def pr(x):
    m=re.fullmatch(r"(\d+)-(\d+)",x);assert m,("시도-성공 칸",x);a,b=int(m[1]),int(m[2]);assert a<=b,("성공>시도",x);return a,b
def sec(x):
    m,s=x.split(":");assert int(s)<60;return int(m)*60+int(s)
def one(g,txt):
    d,h,a,hs,as_,u=g;Q={};P={"A":[],"H":[]};T={};warn=[]
    for l in txt.strip().split("\n"):
        c=[x.strip() for x in l.strip().split("|")]
        if not c[0]:continue
        if c[0]=="Q":Q[c[1]]=[int(x) for x in c[2:]]
        elif c[1]=="TOTAL":T[c[0]]=c
        elif c[0] in P:
            assert len(c)==14,("칸 수",len(c),l);P[c[0]].append(c)
    q={};rows=[]
    for s,t,sc in(("H",h,hs),("A",a,as_)):
        z=Q[s];assert sum(z[:-1])==z[-1]==sc,(t,"쿼터 합",z,sc);q[s.lower()]=z[:-1];assert len(z)>=5
        L=P[s];assert 8<=len(L)<=13,(t,"선수 수",len(L));tt=T[s];tot=[pr(tt[i]) for i in(3,4,5)]+[int(x) for x in tt[6:14]]
        seen=set();got=[[0,0],[0,0],[0,0]]+[0]*8;mn=0
        for c in L:
            assert (t,c[1]) in M,(t,"모르는 이름",c[1]);n=M[t,c[1]];assert n not in seen,(t,"중복",n);seen.add(n)
            fg,p3,ft=pr(c[3]),pr(c[4]),pr(c[5]);v=[int(x) for x in c[6:14]];assert p3[0]<=fg[0] and p3[1]<=fg[1]
            assert 2*(fg[0]-p3[0])+3*p3[0]+ft[0]==v[7],(t,n,"득점 계산",c)
            for i,x in enumerate((fg,p3,ft)):got[i][0]+=x[0];got[i][1]+=x[1]
            for i,x in enumerate(v):got[3+i]+=x
            mn+=sec(c[2]);off,df,ast,pf,stl,to,blk,pts=v
            rows.append("|".join(map(str,[t,"",n,c[2],pts,f"{fg[0]-p3[0]}-{fg[1]-p3[1]}",f"{p3[0]}-{p3[1]}",f"{ft[0]}-{ft[1]}",off,df,ast,stl,blk,to,pf,""])))
        for i,k in enumerate(("FG","3P","FT")):assert tuple(got[i])==tot[i],(t,k,"선수 합",got[i],"팀",tot[i])
        for i,k in enumerate(("OFF","DEF","AST","PF","STL","TO","BLK","PTS")):
            if got[3+i]==tot[3+i]:continue
            if k in("PF","TO") or (k in("OFF","DEF") and 0<tot[3+i]-got[3+i]<=25):warn.append(f"{t} {k} 선수 합 {got[3+i]}, 팀 {tot[3+i]}")
            else:raise AssertionError((t,k,"선수 합",got[3+i],"팀",tot[3+i]))
        assert tot[-1]==sc;need=(200+25*(len(z)-5))*60
        assert abs(mn-need)<=60,(t,"출전 시간 합",mn/60,"기준",need/60)
    return {"q":q,"rows":rows,"src":"r"},warn
def main():
    c=sys.argv[1]
    if c=="todo":
        G=games(sys.argv[2]);S=saved(sys.argv[3]);L=[k for k,g in G.items() if g[0]+g[1]+g[2] not in S]
        print("저장",len(G)-len(L),"남음",len(L))
        for k in L:print(k,G[k][5] or "주소 없음")
    elif c=="check":
        G=games(sys.argv[2]);S=saved(sys.argv[5]);N={};bad=0
        for f in sorted(glob.glob(os.path.join(sys.argv[3],"*.txt"))):
            k=os.path.basename(f)[:-4]
            try:
                r,w=one(G[k],open(f,encoding="utf-8").read());N[k]=r;print("OK",k,"; ".join(w))
            except Exception as e:bad+=1;print("틀림",k,type(e).__name__,e.args)
        os.makedirs(sys.argv[4],exist_ok=True);D={}
        for k,r in N.items():D.setdefault(G[k][0],{})[G[k][0]+G[k][1]+G[k][2]]=r
        for d,g in D.items():
            m={k:v for k,v in S.items() if k.startswith(d)};m.update(g)
            json.dump({"games":m},open(os.path.join(sys.argv[4],"kbl_box_"+d.replace("-","")+".json"),"w",encoding="utf-8"),ensure_ascii=False)
        print("통과",len(N),"틀림",bad,"문서",len(D))
    elif c=="avg":
        S=saved(sys.argv[2]);A={}
        for v in S.values():
            for l in v["rows"]:
                x=l.split("|");o=A.setdefault((x[2],x[0]),[0]*5);o[0]+=1;o[1]+=int(x[4]);o[2]+=int(x[8])+int(x[9]);o[3]+=int(x[10]);o[4]+=int(x[11])
        ok=bad=0
        for l in json.load(open(sys.argv[3],encoding="utf-8"))["players"]:
            x=l.split("|");o=A.get((x[0],x[1])) or next((v for (n,t),v in A.items() if n==x[0] and not x[1]),None)
            if not o:print("없음",x[:2]);bad+=1;continue
            e=[o[1]/o[0]-float(x[3]),o[3]/o[0]-float(x[4]),o[2]/o[0]-float(x[5]),o[4]/o[0]-float(x[6])]
            if max(map(abs,e))>0.051:bad+=1;print("다름",x[0],x[1],"경기",o[0],[round(z,2) for z in e])
            else:ok+=1
        print("경기",len(S),"일치",ok,"불일치",bad)
main()
