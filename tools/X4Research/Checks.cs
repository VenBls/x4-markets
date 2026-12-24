using System.Text;
using System.Xml;

namespace X4Research;

// Artificial minimal XML is confined to these parser tests. The research outputs only use supplied saves.
internal static class Checks
{
    private const string Entries = """
        <log owner="y" ware="hullparts" time="1000" type="produce" v="110"/>
        <log owner="y" ware="hullparts" time="1250" type="trade" v="95"/>
        <log owner="y" ware="hullparts" time="1830" type="produce" v="115" t2="2000" v2="135"/>
        <log owner="y" ware="hullparts" time="2680" type="trade" v="113"/>
        """;
    private static string Fixture(string id, string time, int stored, string rows="") => $$"""
        <savegame>
          <info><game id="X4" version="900" build="1" time="{{time}}" guid="a" seed="b"/></info>
          <universe><component class="sector" macro="a">
            <component class="station" id="{{id}}" owner="argon" code="XAA-001">
              <production originalproduct="hullparts"/>
              <trade><offers><production>
                <trade seller="{{id}}" ware="hullparts" amount="17" price="15100"/>
                <trade buyer="{{id}}" ware="hullparts" amount="11" price="11100"/>
              </production></offers><active><trade flags="buyermoneyvirtual" transferred="5"/></active></trade>
              <connections>
                <connection><component class="storage"><cargo><ware ware="hullparts" amount="{{stored-5}}"/></cargo></component></connection>
                <connection><component class="storage"><cargo><ware ware="hullparts" amount="5"/></cargo></component></connection>
                <connection><component class="production"><production state="producing"/></component></connection>
                <connection><component class="ship_m"><cargo><ware ware="hullparts" amount="400"/></cargo>
                  <trade><offers><production><trade seller="{{id}}" ware="hullparts" amount="400" price="10"/></production></offers></trade>
                </component></connection>
              </connections>
            </component>
          </component></universe>
          <economylog>
            <entries type="cargo"><log owner="{{id}}" ware="hullparts" time="0" type="init" v="100"/>{{rows}}</entries>
            <entries type="tradeoffer"><log owner="{{id}}" ware="hullparts" time="0" type="selloffer" v="20" price="15000" t2="5" price2="15100" v2="17"/></entries>
            <entries type="money"><log owner="private" time="0" type="init" v="1000"/></entries>
          </economylog>
        </savegame>
        """;

    private static World Read(string raw)
    {
        using var stream=new MemoryStream(Encoding.UTF8.GetBytes(raw));
        return World.Parse(stream);
    }

    public static object Run()
    {
        List<string> tests=[];
        void Require(bool ok, string message)
        {
            if(!ok) throw new InvalidDataException("测试未通过 " + message);
            tests.Add(message);
        }
        void Reject<T>(Action fn,string message) where T:Exception
        {
            try { fn(); } catch (T) { tests.Add(message); return; }
            throw new InvalidDataException("应当拒绝 " + message);
        }
        string first=Fixture("x","700",100), second=Fixture("y","3100",113,Entries);
        var a=Read(first);
        var b=Read(second);
        var late = second.Replace("macro=\"a\"", "macro=\"a\" owner=\"teladi\" contested=\"1\"")
            .Replace("code=\"XAA-001\"", "code=\"XAA-001\" spawntime=\"10\" attacktime=\"80\"")
            .Replace(" originalproduct=\"hullparts\"", "");
        var built = Read(late);
        Require(built.Stations["y"] is { Host:"teladi", Owner:"argon", Contested:true, SpawnTime:10, AttackTime:80 },
            "host, owner and lifetime fields stay separate");
        Require(!built.Candidates.Any() && Report.Unlabelled(built).Count()==1,"late producer with a single observed output");
        Require(!Report.Unlabelled(Read(late.Replace("type=\"produce\"", "type=\"trade\""))).Any(),
            "resale alone is not production");
        Require(!Report.Unlabelled(Read(late.Replace(Entries, Entries + "<log owner=\"y\" ware=\"food\" type=\"produce\" time=\"1100\" v=\"1\"/>"))).Any(),
            "do not guess among multiple outputs");
        var p=Comparison.Match(a,b).Single();
        Require(p.Start.Id != p.End.Id && p.Start.Code==p.End.Code,"station remap");
        Require(p.Start.Storage["hullparts"]==100 && p.Start.Modules==1,"exclude ship, aggregate storage");
        Require(p.Start.Offers.Count==2 && p.Start.PrimaryAsk()?.Amount==17 && p.Start.VirtualMoneyFlags==1,"book side and active orders separated");
        Require(a.Asks[("x","hullparts")].Single().EndPriceRaw==15100,"compressed ask endpoint");
        Require(a.MoneyLogs==1 && a.Cargo.Count==1,"money excluded from cargo");
        Require(p.Start.Active.Single() is {Transferred:5,Amount:null,Side:"unknown",VirtualMoney:true},
            "missing order values stay unknown");
        var partial=Read(first.Replace("transferred=\"5\"","seller=\"x\" amount=\"7\" transferred=\"5\" desired=\"12\" price=\"8400\""));
        Require(partial.Stations["x"].Active.Single() is {Side:"sell",Amount:7,Transferred:5,Desired:12,PriceRaw:8400},
            "partial order fields and seller side");
        Require(Comparison.Replay(a,b,p)==new Comparison.Flow(100,50,37,113),"two-snapshot balance");
        Require(Comparison.Measure(a,b,p) is { First.MinVolume:10, Second.MinVolume:22, Relative:220m },"equal windows");
        Require(Comparison.CostIndex(Comparison.Items([p],"argon"))==null,"insufficient basket");
        Require(new Comparison.Activity("X","a",new(0,1),new(1,1)).Relative==null,"zero baseline");
        Reject<InvalidDataException>(()=>Comparison.Match(b,a),"reversed time");
        Reject<InvalidDataException>(()=>Comparison.Match(a,a),"same time");
        Reject<InvalidDataException>(()=>Comparison.Match(a,Read(second.Replace("guid=\"a\"","guid=\"c\""))),"different session");
        Reject<InvalidDataException>(()=>Comparison.Match(a,Read(second.Replace("seed=\"b\"","seed=\"c\""))),"different seed");
        Reject<InvalidDataException>(()=>Comparison.Match(a,Read(second.Replace("build=\"1\"","build=\"2\""))),"different build");
        Reject<InvalidDataException>(()=>Comparison.Match(a,Read(second.Replace("version=\"900\"","version=\"800\""))),"different version");
        Reject<XmlException>(()=>Read("<!DOCTYPE savegame>"+first),"no DTD");
        Require(Comparison.Match(a,Read(second.Replace("argon","teladi"))).Length==0,"ownership change");
        Require(Comparison.Match(a,Read(second.Replace("macro=\"a\"","macro=\"b\""))).Length==0,"location change");
        Require(!Read(first.Replace("class=\"station\"","class=\"station\" state=\"wreck\"")).Candidates.Any(),"no wreck");
        Require(!Read(first.Replace("owner=\"argon\"","owner=\"player\"")).Candidates.Any(),"no player stock");
        Comparison.Flow? Replay(string raw)
        {
            var w=Read(raw);
            return Comparison.Replay(a,w,Comparison.Match(a,w).Single());
        }
        Require(Replay(second.Replace("v2=\"135\"",""))==null,"missing compressed endpoint");
        Require(Replay(second.Replace("v=\"95\"","v=\"120\""))==null,"trade inflow");
        Require(Replay(second.Replace("v=\"113\"","v=\"114\""))==null,"closing mismatch");
        Require(Replay(second.Replace("type=\"trade\"","type=\"drop\""))==null,"loss excluded from delivery");
        Require(Replay(second.Replace("v=\"100\"","v=\"102\""))==null,"different historical prefix");
        Require(Replay(second.Replace("time=\"1250\"","time=\"1000\""))==null,"ambiguous simultaneous events");
        var crossed=Read(second.Replace("time=\"1830\"","time=\"1780\""));
        Require(Comparison.Measure(a,crossed,Comparison.Match(a,crossed).Single())==null,"no interpolation across boundary");
        Require(Read(first.Replace("amount=\"17\"","amount=\"0\"")).Stations["x"].PrimaryAsk()==null,"zero-depth ask");
        var plant=second.Replace("class=\"production\"","class=\"production\" macro=\"factory\" construction=\"7\"")
            .Replace("time=\"3100\"","time=\"2800\"");
        var module=new ReferenceModel.Price("test",1,"test_module","factory",100000,true);
        var product=new ReferenceModel.Price("test",2,"hullparts",null,200,false);
        ReferenceModel.Row Model(string raw,params ReferenceModel.Price[] catalogue)
        {
            var w=Read(raw);
            return ReferenceModel.Evaluate(w,w.Stations["y"],catalogue.Where(x=>x.Macro!=null).ToLookup(x=>x.Macro!),
                catalogue.ToLookup(x=>x.Ware));
        }
        var row=Model(plant,module,product);
        Require(row is {StructureCr:100000,FirstActivityCr:0,SecondActivityCr:0,SecondPerShareCr:1m},
            "only matching constructed module is valued");
        Require(Model(plant.Replace("time=\"2800\"","time=\"2160\""),module,product).Status=="ambiguousBalance",
            "no valuation after invalid end time");
        var early=plant.Replace("time=\"2800\"","time=\"1400\"").Replace("time=\"1830\"","time=\"1310\"")
            .Replace("t2=\"2000\"","t2=\"1330\"").Replace("time=\"2680\"","time=\"1360\"");
        Require(Model(early,module,product) is { FirstActivityCr:0,SecondActivityCr:7400,SecondPerShareCr:1.074m },
            "observed production and outflow only");
        var fractional=early.Replace("time=\"1400\"","time=\"1400.584\"").Replace("time=\"1360\"","time=\"1400.584\"");
        Require(Model(fractional,module,product).SecondActivityCr==7400,"inclusive fractional end time");
        Require(Model(early,module,module,product).Status=="missingOrAmbiguousModule","duplicate catalogue entry");
        Require(Model(early,product).StructureCr==null,"unpriced module");
        Require(Model(early,module).SecondPerShareCr==null,"unpriced product");
        Require(Model(early.Replace("construction=\"7\"","construction=\"7\" state=\"construction\""),module,product).StructureCr==null,
            "construction remains unpriced");
        Require(Model(early.Replace("time=\"1400\"","time=\"1620\""),module,product).Status=="compressedAcrossBoundary",
            "ambiguous windows keep asset only");
        Require(Model(early.Replace("type=\"init\"","type=\"unknown\""),module,product).Status=="missingOrAmbiguousOpening",
            "missing initial observation");
        return new { passed=tests.Count, tests };
    }
}
