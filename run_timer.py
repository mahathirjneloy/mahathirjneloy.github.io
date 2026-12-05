import os

HERE = os.path.dirname(os.path.abspath(__file__))
FILE = os.path.join(HERE, "runner.html")

IMP_OLD = "import {getDatabase,ref,set,query,orderByChild,limitToLast,onValue} from"
IMP_NEW = "import {getDatabase,ref,set,update,serverTimestamp,query,orderByChild,limitToLast,onValue} from"
SUB_OLD = ("submit:async(key,name,score)=>{const u=await ready;"
           "return set(ref(db,'runner/'+key),u?{name,score,uid:u.uid}:{name,score})},")
SUB_NEW = ("start:()=>ready.then(u=>u?set(ref(db,'runs/'+u.uid),{start:serverTimestamp()}):0).catch(()=>{}),\n"
           "  submit:async(key,name,score)=>{const u=await ready;if(!u)throw 0;"
           "return update(ref(db),{['runner/'+key]:{name,score,uid:u.uid},['runs/'+u.uid]:null})},")
BEG_OLD = "reset();clearPtPool();st='run';hideOv();hazRender();hud(true);"
BEG_NEW = BEG_OLD + "try{if(window.LB&&window.LB.start)window.LB.start()}catch(e){}"


def main():
    if not os.path.isfile(FILE):
        print("STOP: runner.html not found next to this script. Nothing changed.")
        return
    with open(FILE, "rb") as f:
        s = f.read().decode("utf-8")
    if "serverTimestamp" in s:
        print("OK: run timer already added, nothing to do.")
    elif any(s.count(a) != 1 for a in (IMP_OLD, SUB_OLD, BEG_OLD)):
        print("STOP: expected code not found. Nothing changed.")
        return
    else:
        s = s.replace(IMP_OLD, IMP_NEW).replace(SUB_OLD, SUB_NEW).replace(BEG_OLD, BEG_NEW)
        with open(FILE, "wb") as f:
            f.write(s.encode("utf-8"))
        print("OK: run timer added to runner.html.")
        print("Now publish the new Firebase rules, upload runner.html, commit.")
    old = os.path.join(HERE, "fix_csp.py")
    if os.path.isfile(old):
        os.remove(old)
        print("Removed old fix_csp.py.")


main()
