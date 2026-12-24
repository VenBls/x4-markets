using System.Globalization;
using System.Text;
using System.Xml;
using System.Xml.Linq;
using System.Xml.Schema;

namespace X4Research;

// Only named text files, read directly from unsigned CAT/DAT pairs. No unpacked game files on disk.
internal static class GameFiles
{
    private static readonly string[] Core =
    [
        "md/md.xsd", "libraries/md.xsd", "libraries/common.xsd", "libraries/scriptproperties.xml",
        "libraries/wares.xml", "libraries/factions.xml",
        "md/notifications.xml", "md/factionlogic_economy.xml", "md/player_evaluator.xml",
        "md/rml_trade_wares.xml", "aiscripts/trade.station.xml", "ui/addons/ego_detailmonitor/menu_station_overview.lua",
        "ui/addons/ego_detailmonitorhelper/helper.lua"
    ];
    private static readonly string[] Data = ["libraries/factions.xml","libraries/wares.xml"];
    private static readonly string[] Addons = ["ego_dlc_boron","ego_dlc_pirate","ego_dlc_split","ego_dlc_terran"];

    // Static catalogue references, not a merge of active extension patches.
    internal static IEnumerable<(string Source,XDocument Wares)> WareCatalogues(string game)
    {
        if(File.ReadAllText(Path.Combine(game,"version.dat")).Trim()!="900")
            throw new InvalidDataException("模块参考价仅检查过 9.00 目录。");
        const string target="libraries/wares.xml";
        yield return ("base",Doc(ReadEntries(game,"",[target])[target]));
        foreach (var id in Addons)
        {
            string dir=Path.Combine(game,"extensions",id);
            if(Directory.Exists(dir)) yield return (id,Doc(ReadEntries(dir,"ext_",[target])[target]));
        }
    }

    internal static object ProductLinks(string game)
    {
        string[] examples=["ship_arg_l_destroyer_02_a","ship_tel_l_destroyer_02_a","ship_par_l_destroyer_02_a","ship_spl_l_destroyer_01_a",
          "ship_ter_l_destroyer_01_a","ship_bor_l_destroyer_01_a","ship_xen_xl_destroyer_01_a"];
        var rows=new List<object>();
        foreach(var (source,doc) in WareCatalogues(game))
        {
            var defs=source=="base"?doc.Root!.Elements("ware"):
                doc.Root!.Elements("add").Where(x=>(string?)x.Attribute("sel")=="/wares").Elements("ware");
            foreach(var def in defs)
            {
                string id=(string?)def.Attribute("id")??"";
                bool selected=examples.Contains(id);
                if(!selected && !((string?)def.Attribute("tags")??"").Split(' ').Contains("economy"))continue;
                foreach(var p in def.Elements("production"))
                {
                    var inputs=p.Element("primary")?.Elements("ware").Where(x=>x.Attribute("ware")!=null)
                        .ToDictionary(x=>(string)x.Attribute("ware")!,x=>(long)x.Attribute("amount")!,StringComparer.Ordinal)
                        ?? new Dictionary<string,long>();
                    rows.Add(new {id,source,line=((IXmlLineInfo)p).LineNumber,method=(string?)p.Attribute("method")??"default",
                        version=900,seconds=(decimal?)p.Attribute("time"),batchOut=(long?)p.Attribute("amount"),
                        effects=p.Element("effects")?.Elements("effect").Select(effect=>effect.Attributes()
                            .ToDictionary(a=>a.Name.LocalName,a=>a.Value)).ToArray() ?? [],
                        isShip=selected,owners=selected?def.Elements("owner").Select(o=>(string?)o.Attribute("faction")).ToArray():null,inputs});
                }
            }
        }
        return rows;
    }

    // Queue order matters. Recycling two products occupies one physical line.
    internal static object PilotQueues(string game)
    {
        if(File.ReadAllText(Path.Combine(game,"version.dat")).Trim()!="900")
            throw new InvalidDataException("Pilot queues require X4 9.00.");
        string[] modules=["prod_gen_hullparts","prod_tel_hullparts","prod_gen_scrap_recycler","prod_gen_energycells"];
        var paths=modules.Select(m=>$"assets/structures/production/macros/{m}_macro.xml").ToArray();
        var files=ReadEntries(game,"",paths);
        return paths.Select(path=>{
            var macro=Doc(files[path]).Root!.Element("macro")!;
            var queue=macro.Element("properties")!.Element("production")!.Element("queue")!;
            return new {macro=(string)macro.Attribute("name")!,path,
                queue=(queue.Attribute("ware")==null ? queue.Elements("item") : new[]{queue})
                    .Select(q=>new {ware=(string)q.Attribute("ware")!,method=(string?)q.Attribute("method")??"default"})};
        });
    }

    // Manager defaults describe the faction's starting behaviour, never a profit multiplier.
    internal static object FactionDefaults(string game)
    {
        if(File.ReadAllText(Path.Combine(game,"version.dat")).Trim()!="900")
            throw new InvalidDataException("派系脚本目前仅核对过 9.00。");
        const string target="md/factionlogic.xml";
        var defaults=new List<object>();
        var found=new HashSet<string>(StringComparer.Ordinal);
        foreach(var source in new[]{"base"}.Concat(Addons))
        {
            string root=source=="base"?game:Path.Combine(game,"extensions",source);
            if(!Directory.Exists(root))continue;
            var doc=Doc(ReadEntries(root,source=="base"?"":"ext_",[target])[target]);
            foreach(var cue in doc.Descendants("cue"))
            {
                string? Param(string name)=>(string?)cue.Elements("param").FirstOrDefault(p=>(string?)p.Attribute("name")==name)?.Attribute("value");
                if(Param("Faction") is not string f || !f.StartsWith("faction.",StringComparison.Ordinal)
                    || Param("BaseAggressionLevel") is not string aggression
                    || Param("BaseAvariceLevel") is not string avarice) continue;
                string id=f["faction.".Length..];
                if(!found.Add(id)) throw new InvalidDataException("派系配置出现多条定义，请先核对补丁顺序。");
                var preferences=(Param("PreferredHQTypes")??"").Trim('[',']').Split(',',StringSplitOptions.TrimEntries|StringSplitOptions.RemoveEmptyEntries);
                var first=preferences.FirstOrDefault()?.Trim('\'');
                if(first=="macro.landmarks_tel_tradestation_01_macro")first="tradestation";
                defaults.Add(new {id,source,line=((IXmlLineInfo)cue).LineNumber,
                  aggression=aggression.Replace("moodlevel.",""),avarice=avarice.Replace("moodlevel.",""),firstHQ=first});
            }
        }
        return defaults;
    }

    private static Dictionary<string,string> ReadEntries(string root, string prefix, string[] names)
    {
        var files = new Dictionary<string,string>(StringComparer.Ordinal);
        var wanted = names.ToHashSet(StringComparer.Ordinal);
        var cats = Directory.EnumerateFiles(root, prefix+"??.cat").Where(p=>
        {
            string name = Path.GetFileNameWithoutExtension(p);
            return name.Length==prefix.Length+2 && name.StartsWith(prefix,StringComparison.Ordinal) && name[^2..].All(char.IsAsciiDigit);
        }).OrderDescending(StringComparer.Ordinal);
        foreach (var cat in cats)
        {
            long offset=0;
            using var stream=File.OpenRead(Path.ChangeExtension(cat, ".dat"));
            foreach (string line in File.ReadLines(cat))
            {
                if (line.Length==0) continue;
                int checksum = line.LastIndexOf(' ');
                int stamp = checksum>0 ? line.LastIndexOf(' ',checksum-1) : -1;
                int size = stamp>0 ? line.LastIndexOf(' ',stamp-1) : -1;
                if (size<1 || !long.TryParse(line.AsSpan(size+1,stamp-size-1), NumberStyles.None,
                        CultureInfo.InvariantCulture,out long length) || length>stream.Length-offset)
                    throw new InvalidDataException("无法识别 CAT 目录或 DAT 大小不一致。");
                string path=line[..size];
                if (wanted.Remove(path))
                {
                    if (length is 0 or > 32*1024*1024) throw new InvalidDataException("目标文本大小超出预期。");
                    var bytes=new byte[(int)length];
                    stream.Position=offset;
                    stream.ReadExactly(bytes);
                    files[path]=Encoding.UTF8.GetString(bytes).TrimStart('\uFEFF');
                }
                offset+=length;
            }
            if (offset!=stream.Length) throw new InvalidDataException("CAT 与 DAT 长度不符。");
            if (wanted.Count==0) break;
        }
        if(wanted.Count!=0) throw new InvalidDataException("未找到 "+string.Join(", ",wanted));
        return files;
    }

    private static XmlReader ReadXml(string text) => XmlReader.Create(new StringReader(text),
        new XmlReaderSettings { DtdProcessing=DtdProcessing.Prohibit, XmlResolver=null });

    private static XDocument Doc(string text)
    {
        using var xml = ReadXml(text);
        return XDocument.Load(xml,LoadOptions.SetLineInfo);
    }

    private static XmlSchema Schema(string xml,XmlSchema? include=null)
    {
        using var reader=ReadXml(xml);
        var schema=XmlSchema.Read(reader,null) ?? throw new InvalidDataException("无法读取 XSD。");
        if (include!=null) schema.Includes.OfType<XmlSchemaInclude>().Single().Schema=include;
        return schema;
    }

    public static object Exchange(string game,string extension)
    {
        string version=File.ReadAllText(Path.Combine(game,"version.dat")).Trim();
        if(version!="900") throw new InvalidDataException("此原型以 X4 9.00 为基线。");
        string[] needed=["md/md.xsd","libraries/md.xsd","libraries/common.xsd","ui/core/addon.xsd",
            "ui/addons/ego_interactmenu/ui.xml","ui/addons/ego_detailmonitorhelper/ui.xml","ui/addons/ego_detailmonitor/ui.xml"];
        var files=ReadEntries(game,"",needed);
        var schema=Schema(files[needed[0]],Schema(files[needed[1]],Schema(files[needed[2]])));
        XDocument Check(string relative,XmlSchema s)
        {
            var doc=Doc(File.ReadAllText(Path.Combine(extension,relative)));
            var set=new XmlSchemaSet{XmlResolver=null};
            set.Add(s);
            set.Compile();
            doc.Validate(set,null);
            return doc;
        }
        var md=Check("md/x4m_exchange.xml",schema);
        var ui=Check("ui.xml",Schema(files[needed[3]]));
        var addonName=(string?)ui.Root?.Attribute("name");
        if(string.IsNullOrEmpty(addonName)||addonName.StartsWith("ego_",StringComparison.OrdinalIgnoreCase))
            throw new InvalidDataException("第三方界面不能使用原版保留的 ego_ 名称。");
        var ids=needed.Skip(4).Select(key=>(string?)Doc(files[key]).Root?.Attribute("name")).ToHashSet();
        if(ui.Descendants("dependency").Any(dep=>!ids.Contains((string?)dep.Attribute("name"))))
            throw new InvalidDataException("界面依赖与基础游戏名称不符。");
        var uiFiles=ui.Descendants("file").Select(e=>(string?)e.Attribute("name")).ToArray();
        if((!uiFiles.SequenceEqual(new[]{"ui/locale.lua","ui/market.lua"}) &&
            !uiFiles.SequenceEqual(new[]{"ui/locale.lua","ui/market.lua","ui/live.lua"})) ||
           uiFiles.Any(name=>!File.Exists(Path.Combine(extension,name!))))
            throw new InvalidDataException("语言表、交易台或可选网页连接文件缺失，或加载顺序错误。");
        var manifest=Doc(File.ReadAllText(Path.Combine(extension,"content.xml")));
        if((string?)manifest.Root?.Attribute("id")!="x4m_exchange" ||
            (string?)manifest.Root?.Attribute("save")!="false" ||
            (string?)manifest.Root?.Element("dependency")?.Attribute("version")!=version)
            throw new InvalidDataException("扩展清单与目标版本不符。");
        var libs=md.Descendants("library").Select(x=>(string?)x.Attribute("name")).ToArray();
        if(libs.Distinct().Count()!=libs.Length||md.Descendants("include_actions").Any(x=>!libs.Contains((string?)x.Attribute("ref"))))
            throw new InvalidDataException("重复或缺失的脚本库。");
        string[] allowed=["mdscript","cues","cue","library","conditions","actions","delay","cue_is_complete",
            "check_value","do_if","do_elseif","do_else","do_all","do_for_each","sort_list","include_actions","debug_text","event_game_loaded",
            "event_ui_triggered","find_sector","find_station_by_true_owner","set_value","remove_value","append_to_list","raise_lua_event","reset_cue","transfer_money","find_ship","event_trade_completed","find_buy_offer","find_sell_offer","event_object_destroyed","event_object_attacked","event_object_launched_distressdrone","event_object_abandoned","event_object_changed_true_owner","event_build_finished","create_group","add_to_group","clear_group",
            "event_trade_cancelled","event_object_production_started","event_object_production_finished","event_object_production_cancelled","get_ware_reservation"];
        var extra=md.Root!.DescendantsAndSelf().Select(x=>x.Name.LocalName).Except(allowed).ToArray();
        foreach(var sort in md.Descendants("sort_list")){
            if(sort.Ancestors("library").FirstOrDefault()?.Attribute("name")?.Value=="FinanceProjection"
                && sort.Attribute("list")?.Value is "$M5P" or "$M5Q") continue;
            if(sort.Attribute("list")?.Value is not ("$M4.$yards" or "$M4.$sellers" or "$M4Buyer.$prices")
                || sort.Ancestors("library").FirstOrDefault()?.Attribute("name")?.Value is not ("FinanceNetwork" or "FinanceRoutes"))
                throw new InvalidDataException("排序只允许在供应网络和预测临时列表内执行。");
        }
        if(extra.Length!=0)throw new InvalidDataException("未审查的脚本指令 "+string.Join(", ",extra));
        // Allow the two bank transfers only in the confirmed UI path. Clock,
        // listings, debt service and the optional test panel cannot move game money.
        static string? Owner(XElement node) => (string?)node.Ancestors().First(x=>x.Name.LocalName is "library" or "cue").Attribute("name");
        XElement SingleCall(string name,string parent){
            var call=md.Descendants("include_actions").Single(x=>(string?)x.Attribute("ref")==name);
            if(Owner(call)!=parent)throw new InvalidDataException("交易调用路径异常 "+name);
            return call;
        }
        var executeCall=SingleCall("Execute","Input");
        if((string?)executeCall.Parent?.Attribute("value")!="$Command == 'confirm' and Exchange.$Pending != ''")
            throw new InvalidDataException("交易必须先确认。");
        var walletCall=SingleCall("WalletTransfer","Execute");
        // Web instructions share the market routines. They must never inherit the
        // native review path, credit operations or game-wallet privileges.
        SingleCall("LiveTrade","WebInput");
        var webNodes=new HashSet<string>(StringComparer.Ordinal);
        void Visit(string name){
            if(!webNodes.Add(name))return;
            if(name is "Input" or "Execute" or "WalletTransfer" or "Originate" or "CollectDebt" or "ProcessTick")
                throw new InvalidDataException("网页交易触及非交易逻辑 "+name);
            var block=md.Descendants().Single(x=>x.Name.LocalName is "library" or "cue" && (string?)x.Attribute("name")==name);
            foreach(var link in block.Descendants("include_actions"))Visit(link.Attribute("ref")!.Value);
        }
        Visit("WebInput");
        if(!webNodes.Contains("MarketOrder") || !webNodes.Contains("LiveSnapshot"))
            throw new InvalidDataException("网页交易未使用统一行情与账本。");
        // The comparison may update its own tables and the display packet.
        // Never enter settlement, publish news, or draw from the pricing RNG.
        foreach(var block in md.Descendants().Where(e=>e.Name.LocalName is "library" or "cue"
            && e.Attribute("name")?.Value.StartsWith("Finance",StringComparison.Ordinal)==true)){
            foreach(var e in block.Element("actions")?.Descendants()??[]){
                if(e.Name.LocalName is "transfer_money" or "debug_text" or "raise_lua_event" ||
                    (e.Name=="include_actions" && !e.Attribute("ref")!.Value.StartsWith("Finance",StringComparison.Ordinal)) ||
                    (e.Name=="set_value" && (e.Attribute("min")!=null || e.Attribute("max")!=null)))
                    throw new InvalidDataException("观测不允许调用结算、发布消息或抽取随机数。");
                if(e.Name.LocalName is "set_value" or "remove_value" or "append_to_list"){
                    var dest=e.Attribute("name")!.Value;
                    if(!dest.StartsWith('$') && dest!="Exchange.$Finance")
                        throw new InvalidDataException("观测写入了其他账户或市场状态。");
                }
                if(e.Attribute("result") is {} result && !result.Value.StartsWith('$'))
                    throw new InvalidDataException("观测结果必须写入本地变量。");
            }
        }
        var transfers=md.Descendants("transfer_money").ToArray();
        if((string?)walletCall.Parent?.Attribute("value")!="$Op == 'deposit' or $Op == 'withdraw'" ||
            transfers.Length!=2 || transfers.Any(e=>Owner(e)!="WalletTransfer" ||
                (string?)e.Attribute("amount")!="($AmountCT)ct" || e.Attribute("result")!=null) ||
            !transfers.Select(e=>$"{e.Attribute("from")?.Value}->{e.Attribute("to")?.Value}")
                .SequenceEqual(["faction.player->faction.ownerless","faction.ownerless->faction.player"]))
            throw new InvalidDataException("游戏钱包只能处理确认后的入金或出金。");
        var boundary=md.Descendants("library").Single(e=>(string?)e.Attribute("name")=="WalletTransfer");
        var balanceReads=boundary.Descendants("set_value").Where(e=>(string?)e.Attribute("exact")=="(player.money)L").ToArray();
        if(balanceReads.Length!=2 || (string?)balanceReads[0].Attribute("name")!="$BeforeWallet" ||
            (string?)balanceReads[1].Attribute("name")!="$Wallet.$balance" ||
            transfers.Any(t=>XNode.DocumentOrderComparer.Compare(balanceReads[0],t)>=0 ||
                XNode.DocumentOrderComparer.Compare(t,balanceReads[1])>=0))
            throw new InvalidDataException("每笔游戏钱包转账都需要在同一动作内读取前后余额。");
        foreach(var op in md.Descendants().Where(e=>e.Name.LocalName is "create_group" or "add_to_group" or "clear_group")) {
            var watch=(string?)op.Attribute("groupname")??(string?)op.Attribute("group");
            if(watch is not ("Exchange.$HullWatch" or "Exchange.$YardWatch" or "Exchange.$FinanceWatch" or "Exchange.$PlantWatch"))throw new InvalidDataException("非观察组 "+watch);
        }
        foreach(var el in md.Descendants().Where(e=>e.Name.LocalName is "set_value" or "remove_value" or "append_to_list")){
            var name=(string?)el.Attribute("name")??"";
            if(!name.StartsWith('$') && !name.StartsWith("Exchange.$",StringComparison.Ordinal)
                && name!="player.entity.$X4M_Exchange_Snapshot" && name!="player.entity.$X4M_Area" && name!="player.entity.$X4M_Live"
                && name!="player.entity.$X4M_HQ")throw new InvalidDataException("账户以外的写入目标 "+name);
            if(name=="player.entity.$X4M_HQ" && Owner(el)!="Snapshot" && !(Owner(el)=="Input" && el.Name.LocalName=="remove_value"))
                throw new InvalidDataException("总部地图引用只能来自游戏内快照。");
            if(name=="player.entity.$X4M_Live" && Owner(el) is not ("LiveSnapshot" or "WebInput")
                && !(Owner(el)=="WebReload" && el.Name.LocalName=="remove_value"))
                throw new InvalidDataException("网页快照来源错误。");
        }
        return new {version,mdXsd=true,uiXsd=true,libraries=libs.Length,cues=md.Descendants("cue").Count(),
            manifest="id / save / game dependency only",runtimeVerified=false};
    }

    private static object Probe(Dictionary<string,string> files, string file)
    {
        var common=Schema(files["libraries/common.xsd"]);
        var md=Schema(files["libraries/md.xsd"],common);
        var root=Schema(files["md/md.xsd"],md);
        var schemas=new XmlSchemaSet{ XmlResolver=null };
        schemas.Add(root);
        schemas.Compile();
        var script=Doc(File.ReadAllText(file));
        script.Validate(schemas,null);

        // Limited lint for this read-only probe, not a checker for arbitrary extensions.
        string[] allowed=["mdscript","cues","cue","library","actions","conditions","delay","cue_is_complete",
            "check_value","check_any","do_if","do_elseif","do_else","do_all","do_for_each","include_actions","debug_text",
            "get_ware_reservation","find_buy_offer","find_sell_offer","find_station_by_true_owner","set_value","remove_value","append_to_list",
            "event_cue_signalled","signal_cue_instantly","event_game_loaded","cancel_cue","reset_cue",
            "event_trade_started","event_trade_cancelled","event_trade_completed",
            "event_object_production_started","event_object_production_finished","event_object_production_cancelled",
            "event_build_started","event_build_finished","event_build_cancelled"];
        var tags = script.Root!.DescendantsAndSelf().Select(x=>x.Name.LocalName).Distinct().Order(StringComparer.Ordinal).ToArray();
        if (tags.Except(allowed).Any()) throw new InvalidDataException("探针含未审查的指令 " + string.Join(", ",tags.Except(allowed)));
        foreach (var action in script.Descendants()) {
            var dest=action.Name.LocalName switch {
                "set_value" or "remove_value" or "append_to_list" or "find_station_by_true_owner" => "name",
                "find_sell_offer" or "find_buy_offer" or "get_ware_reservation" => "result",
                _ => null
            };
            if (dest!=null && !(action.Attribute(dest)?.Value.StartsWith('$')??false))
                throw new InvalidDataException("探针只能写入本地变量。");
            if (action.Name=="signal_cue_instantly" && (string?)action.Attribute("cue")!="ProbeSite")
                throw new InvalidDataException("探针只能启动本站采样。");
            if ((action.Name=="cancel_cue" && (string?)action.Attribute("cue")!="parent") ||
                (action.Name=="reset_cue" && (string?)action.Attribute("cue")!="this"))
                throw new InvalidDataException("探针只能重置或结束自身观察。");
            if (action.Name=="debug_text"){
                var text=action.Attribute("text")?.Value??"";
                if (!text.StartsWith("'X4M|M1|",StringComparison.Ordinal) ||
                    new[]{".idcode",".name",".macro",".owner",".trueowner",".sector","player.money","event.param","event.object"}.Any(text.Contains))
                    throw new InvalidDataException("探针包含未经审核的日志字段。");
            }
        }
        var libraries=script.Descendants("library").Select(x=>(string?)x.Attribute("name")).ToHashSet();
        if (script.Descendants("include_actions").Any(x=>!libraries.Contains((string?)x.Attribute("ref"))))
            throw new InvalidDataException("探针中的库引用无效。");
        var names=script.Descendants("cue").Select(x=>(string?)x.Attribute("name")).ToArray();
        if (names.Distinct().Count()!=names.Length) throw new InvalidDataException("探针中的 cue 名称重复。");
        var manifest=Doc(File.ReadAllText(Path.Combine(Path.GetDirectoryName(Path.GetFullPath(file))!,"..","content.xml")));
        if ((string?)manifest.Root?.Attribute("id")!="x4m_observe" || (string?)manifest.Root?.Attribute("save")!="false"
            || (string?)manifest.Root?.Element("dependency")?.Attribute("version")!="900")
            throw new InvalidDataException("探针的 content.xml 与项目预期不符。");
        return new { mdXsd="passed", manifest="checked id, save and version only", runtimeVerified=false,
            cueCount=names.Length, elements=tags };
    }

    private static object Counts(string name,Dictionary<string,string> entries)
    {
        var factions=Doc(entries["libraries/factions.xml"]).Descendants("faction").Where(f=>f.Attribute("id")!=null).ToArray();
        var wares=Doc(entries["libraries/wares.xml"]).Descendants("ware")
            .Where(w=>w.Attribute("id")!=null && ((string?)w.Attribute("tags") ?? "").Split(' ').Contains("economy")).ToArray();
        return new { source=name, factionDefinitions=factions.Length,
            explicitAccountDefinitions=factions.Where(f=>f.Element("account")!=null).Select(f=>f.Attribute("id")!.Value).ToArray(),
            economyTaggedDefinitions=wares.Length };
    }

    private static int Locate(string file, string token)
    {
        int i=file.IndexOf(token,StringComparison.Ordinal);
        return i<0 ? 0 : file.AsSpan(0,i).Count('\n')+1;
    }

    public static object Inspect(string game,string? probe=null)
    {
        string version=File.ReadAllText(Path.Combine(game,"version.dat")).Trim();
        if (version!="900") throw new InvalidDataException("本次基准只覆盖 X4 9.00。请先检查本地版本差异。");
        var files=ReadEntries(game,"",Core);
        var defs=new List<object>{Counts("base",files)};
        foreach(var name in Addons)
        {
            string dir=Path.Combine(game,"extensions",name);
            if(Directory.Exists(dir)) defs.Add(Counts(name, ReadEntries(dir,"ext_",Data)));
        }
        const string properties="libraries/scriptproperties.xml", xsd="libraries/common.xsd";
        var propertyElements=Doc(files[properties]).Descendants("property")
            .ToLookup(p=>(string?)p.Parent?.Attribute("name")+"."+(string?)p.Attribute("name"));
        string[] requiredProperties=[
            "component.trueowner","component.coverowner","component.exists","component.iswreck","component.isoperational","component.isknown","object.idcode",
            "component.attention","component.macro","component.sector","component.isplayerowned",
            "object.buildresourcevalue","defensible.productions","container.originalproduct","container.products",
            "container.builds.queued","container.builds.inprogress","container.buildresources.{$build}","container.neededbuildresources.{$build}",
            "build.exists","build.iscancelled","build.isshipbuild",
            "container.resources","container.resources.primary","container.cargo.{$ware}.target","container.sellprice.{$ware}",
            "container.buyprice.{$ware}","container.buildprice.{$ware}","container.referenceprice.{$ware}",
            "container.referenceprofit.{$ware}.{$price}.{$amount}","container.productionmoney",
            "container.hastradesubscription","container.istraderestricted.{$ware}","container.hasownaccount","faction.hasownaccount",
            "station.isshipyard","station.iswharf","production.isproducing","production.iswaitingforresources",
            "production.iswaitingforstorage","production.ispaused","production.ispausedmanually","production.resources.{$ware}.primary",
            "trade.exists","trade.buyer","trade.seller","trade.ware","trade.amount","trade.isoffer","trade.isorder",
            "trade.unitprice","trade.transferredamount","trade.hasdynamicprice",
            "trade.destroyedamount","trade.offeramount","trade.buyfree","trade.sellfree",
            "trade.iswareexchange","trade.iscrewexchange","trade.ismission","ware.averageprice","player.age","player.money",
            "player.gameversion","player.gamebuild"
        ];
        var propertyLines=requiredProperties.ToDictionary(key=>key,key=>
            propertyElements[key].FirstOrDefault() is IXmlLineInfo line ? line.LineNumber : 0);
        string[] actions=["event_trade_started","event_trade_completed","event_trade_cancelled","event_player_trade_completed",
            "event_object_production_started","event_object_production_finished","event_object_production_cancelled","event_object_changed_owner","event_object_changed_true_owner","event_contained_sector_changed_owner",
            "event_object_destroyed","event_faction_relation_changed","event_build_started","event_build_finished","event_build_cancelled","find_station_by_true_owner",
            "generate_shortage_reports","find_sell_offer","find_buy_offer","get_ware_reservation","transfer_money",
            "raise_lua_event","event_ui_triggered","event_player_money_updated","add_stock"];
        var actionLines=actions.ToDictionary(key=>key,key=>Locate(files[xsd],"<xs:element name=\""+key+"\""));
        Dictionary<string,string> examples=new()
        {
            ["md/notifications.xml"]="$trade.unitprice * $trade.transferredamount",
            ["md/player_evaluator.xml"]="$Station.buildresourcevalue",
            ["md/factionlogic_economy.xml"]="<generate_shortage_reports object=\"$Object\"",
            ["md/rml_trade_wares.xml"]="The amount of the order will be 0",
            ["aiscripts/trade.station.xml"]="event.param.isorder",
            ["ui/addons/ego_detailmonitor/menu_station_overview.lua"]="GetNumCargoStatistics(",
            ["ui/addons/ego_detailmonitorhelper/helper.lua"]="GetTransactionLog("
        };
        var exampleLines=examples.ToDictionary(kv=>kv.Key,kv=>Locate(files[kv.Key],kv.Value));
        if(propertyLines.Values.Concat(actionLines.Values).Concat(exampleLines.Values).Contains(0))
            throw new InvalidDataException("存在未定位到的参照 " + string.Join(", ",propertyLines.Concat(actionLines)
                .Concat(exampleLines).Where(x=>x.Value==0).Select(x=>x.Key)));
        var ware=Doc(files["libraries/wares.xml"]).Descendants("ware").Single(w=>(string?)w.Attribute("id")=="hullparts");
        var recipe=ware.Elements("production").Select(p=>new {
            method=(string?)p.Attribute("method"), seconds=(int?)p.Attribute("time"), amount=(int?)p.Attribute("amount"),
            inputs=p.Element("primary")?.Elements("ware").ToDictionary(w=>(string)w.Attribute("ware")!,w=>(int)w.Attribute("amount")!)
        }).ToArray();
        return new { version,definitions=defs,propertyLines,actionLines,exampleLines,
            hullparts=new { min=(int?)ware.Element("price")?.Attribute("min"), average=(int?)ware.Element("price")?.Attribute("average"),
                max=(int?)ware.Element("price")?.Attribute("max"),recipe },
            probe=probe==null ? null : Probe(files,probe) };
    }
}
