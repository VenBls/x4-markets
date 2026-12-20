// A wire reports evidence already present in the sampled worlds. Different
// editorial perspectives can discuss one incident without re-pricing it.
export function wire(b,c,frames,intel,topic='all'){
  const events=[],locks=new Map(),d=b.countries.find(x=>x.code===c.d);
  const zone=d.zones.find(z=>z.id===c.zone),z=zone.name,area=c.d+' · '+z;
  const symbol=frames[0].prices.find(p=>p.hq===c.hq)?.origin||c.d+'-IX';
  const name=b.materials[c.part].name,D=c.d,A=c.a,lag=c.delay,war=c.kind==='war';
  const role={war:'战报',economy:'产业',tape:'行情',rumor:'传闻'};
  const emit=(group,at,origin,source,level,kind,title,detail,asset=symbol)=>{
    if(topic==='all'||topic===kind)events.push({group,at,origin,source,level,kind,title,detail,asset,section:role[kind]});
  };
  const admit=(key,t,rank=1,cooldown=20)=>{
    const last=locks.get(key);
    if(last&&t-last.t<cooldown&&rank<=last.rank)return false;
    locks.set(key,{rank,t});return true;
  };
  const fmt=v=>v.toLocaleString('zh-CN'),sgn=p=>(p>0?'+':'')+p.toFixed(2)+'%';
  const stats=new Map();
  const pct=n=>Math.round(n*100)+'%';
  for(const [i,fr] of frames.entries()){
    const t=fr.t,k=t-lag,old=frames[i-1],r=fr.regs.find(r=>r.cc===D);
    const rec=fr.prices.find(p=>p.origin===symbol),tag=fr.intel;
    if(t===-7)emit('BASE',t,t,'交易所数据部','info','economy','市场基准已建立',
      '9A 样本含 627 座生产站。'+(c.background==='tape'?'按游戏分钟回放首段库存及报价，两条路径共用同一段历史。':'无干预路径保持末次采样，便于比较净影响。'),'XSE-ALL');
    if(war){
      if(c.warning&&A!=='XEN'&&D!=='XEN'&&k===-5)emit('F-00',t,-6,'边境商会','rumor','rumor','观察到异常集结',
        A+' 舰船已在 '+z+' 附近集结。关系转冷，市场开始消化风险，尚无开战确认。',D+'-IX');
      if(t===0&&intel&&lag>0)emit('F-01',t,0,'前线侦察','private','war',A+' 舰队转向'+z,
        '本地传感器发现 '+c.commit+' 艘主力舰。公开行情延迟 '+lag+' 分钟，侦察信息只对你可见。',D+'-IX');
      if(t===2&&intel&&lag>0&&c.hq&&c.damage>0)emit('F-02',t,2,'卫星直报','private','war','总部结构降至 '+tag.hp+'%',
        c.hq+' 回传受击信息，交易所尚未核实本次受损。');
      if(k===0)emit('F-01',t,0,'星海通讯社','urgent','war',A==='XEN'?'XEN 发起突袭':A+' 与 '+D+' 爆发冲突',
        area+' 进入警戒。'+(A==='XEN'||D==='XEN'?'既有敌对关系延续，以舰队进入和损失为准。':'此前对开战的预期为 '+pct(r.prior)+'。')+'受影响行业按暴露程度分化。',D+'-IX');
      if(t===Math.max(3,lag)&&lag>0){
        const tag=frames[3+7].intel;
        if(A!=='XEN')emit('F-03',t,3,A+' 作战公报','claim','war',tag.d?A+' 宣称击毁 '+tag.d+' 艘敌舰':A+' 称前进通道已经打开',
          '该方只披露进攻进展与对手损失，没有说明己方代价。独立核验尚未完成。',A+'-IX');
        if(D!=='XEN')emit('F-03',t,3,D+' 防卫通报','claim','war',tag.a?D+' 宣称已击毁 '+tag.a+' 艘来袭舰艇':D+' 称守军仍在作战',
          z+(c.hq&&tag.hp<100?' 的工业设施已受损，通报没有披露具体程度。':' 的守军仍在集结，未公布自身损失。'),D+'-IX');
      }
      if(k===3){
        const loss=fr.casualties;
        emit('F-03',t,3,'交易所核验','verified','war','双方战损初步核实',
          A+' 损失 '+loss.att+' 艘，'+D+' 损失 '+loss.def+' 艘主力舰、'+loss.freight+' 艘运输及采矿船。以上为同一战场的累计数据。',D+'-IX');
      }
      if(k===c.length){
        const loss=fr.casualties;
        const outcome=c.result==='capture'?'控制权转至 '+A:c.result==='repel'?D+' 守住'+z:'控制权仍有争议';
        emit('F-04',t,c.length,'星区管理局','verified','war',outcome,
          area+'，主力舰损失 '+A+' '+loss.att+' 艘、'+D+' '+loss.def+' 艘，物流船损失 '+loss.freight+' 艘。'+
          (c.result==='capture'?'总部属地须连续三次确认平稳后转板。':c.cease?'双方停止交火。':'战事仍在继续。'));
      }
    }else if(c.kind!=='quiet'&&k===0){
      const action={shipyard:'新增造舰订单',power:'能源供应收紧',dump:'出现集中抛售'}[c.kind];
      emit('P-01',t,0,'产业通讯','urgent','economy',D+' '+action,
        name+' 的现货供需发生变化，关注上游库存、采购报价和下游停产。',fr.prices.find(p=>p.listed===D&&p.product===c.part)?.origin||symbol);
    }
    if(!old)continue;
    const past=old.regs.find(a=>a.cc===D);
    if(r.halt>0&&!past.halt)emit('M-'+t,t,t,'交易所公告','urgent','tape',D+' 触发大盘熔断',
      '股指较当地前收下跌超过或达到 7%，暂停本地股票、股指交易 '+r.halt+' 分钟，外汇仍报价。',D+'-IX');
    if(!r.halt&&past.halt)emit('M-'+t,t,t,'交易所公告','verified','tape',D+' 熔断结束',r.open?'恢复交易，个股仍受本时段涨跌停限制。':'目前为正常休市，等待下一次开盘。',D+'-IX');
    if(r.queued>=15&&admit('queue',t,r.queued>=24?2:1))emit('Q-'+t,t,t,'船厂采购处','info','economy',D+' 造舰排队达 '+r.queued+' 艘',
      '正在建造 '+r.building+' 艘，关键物资平均目标缺口 '+pct(r.shortage)+'。能否交付取决于供应商开工与库存。',D+'-IX');
    for(const p of fr.prices){
      if(p.type!==1)continue;
      const last=old.prices[p.id-1];
      if(!last)continue;
      if(p.origin===symbol&&p.code!==last.code)emit('L-'+t,t,t,'上市委员会','verified','economy',last.code+' 转板至 '+p.cc,
        '新代码 '+p.code+'。股本、持仓、历史行情和本时段涨跌停价格均连续。',p.origin);
      if(p.listed!==D&&p.listed!==c.third&&p.listed!==A)continue;
      if(p.hq&&fr.areas[p.hq]&&p.stress>=1&&last.stress<p.stress&&admit('hull'+p.cc,t,p.stress))emit('F-02',t,Math.max(0,k),'设施监测','urgent','war',p.code+' 总部'+(p.stress>=2?'重创':'遇袭'),
        p.where+'，结构剩余 '+fr.areas[p.hq].hp+'%。'+(p.stress>=2?'重伤期间抑制正面订单刺激。':'请结合开工和停产情况判断。'),p.origin);
      if(!stats.has(p.id))stats.set(p.id,0);
      const duration=p.measured!==0&&p.ratio>=0&&p.ratio<.15?stats.get(p.id)+1:0;
      stats.set(p.id,duration);
      if(duration>=10&&admit('stock'+p.cc,t,p.ratio<.05?2:1))emit('P-'+t,t,t,'产业数据部','info','economy',
        p.cc+' '+p.firm+' 库存偏低','已连续 '+duration+' 次低于目标的 15%。最新均值 '+pct(p.ratio)+'，可能来自旺销或停产。',p.origin);
      if(p.ma5&&p.ma20&&p.active&&last.active&&i>=20&&Math.abs(p.ma5/p.ma20-1)>.0008&&
        ((p.ma5>p.ma20&&last.ma5<=last.ma20)||(p.ma5<p.ma20&&last.ma5>=last.ma20))&&admit('cross'+p.cc,t,1,12)){
        emit('T-'+t,t,t,'盘面监测','info','tape',p.code+(p.ma5>p.ma20?' 均线金叉':' 均线死叉'),
          'MA5 '+(p.ma5/100).toFixed(2)+'，MA20 '+(p.ma20/100).toFixed(2)+'。这是历史价格信号。',p.origin);
      }
    }
    for(const sign of [1,-1]){
      const hits=fr.prices.filter(p=>p.band===sign&&old.prices[p.id-1]?.band!==sign);
      if(hits.length){
        const main=hits.find(p=>p.origin===symbol)||hits[0];
        emit('B-'+t+'-'+sign,t,t,'行情监控',sign>0?'up':'down','tape',main.code+(hits.length>1?' 等 '+hits.length+' 只股票':'')+'触及'+(sign>0?'涨停':'跌停'),
          hits.slice(0,4).map(q=>q.name).join('、')+'。'+(sign>0?'暂停追多。':'暂停追空。'),main.origin);
      }
    }
    if(t===15&&r.capacity)emit('E-15',t,t,'经营数据部','verified','economy',D+' 生产快报 · 开工率 '+pct(r.running/r.capacity),
      '在岗 '+fmt(r.workers)+' 人，较无干预对照 '+sgn(100*(r.workers/Math.max(1,r.baseWorkers)-1))+
      '。开工 '+r.running+'/'+r.capacity+' 个模块。未取得完整利润账目。',D+'-IX');
    if(rec&&rec.earnings&&k===5&&admit('source',t)&&c.kind!=='quiet'){
      const g=rec.earnings;
      emit('V-1',t,t,'估值观察','info','economy',rec.code+' 价格与经营估值差 '+sgn(100*(rec.px/g.v-1)),
        rec.working+'/'+rec.capacity+' 个生产模块运转，消息溢价 '+sgn(g.premium/100)+'。估值依据经营代理指标计算。',rec.origin);
    }
    for(const story of fr.history.filter(s=>s.category===2||s.category===5)){
      const p=fr.prices[story.asset-1];
      if(p&&p.origin===symbol&&admit('rumor'+p.code+story.category,t))
        emit('R-'+p.id,t,t,story.category===2?'货运圈耳语':'交易所核验',story.category===2?'rumor':'verified','rumor',p.code+' 库存消息',story.body,p.origin);
    }
    for(const story of fr.history){
      const s=fr.prices[story.asset-1];
      if(!s?.network||![1,3].includes(story.category)||!admit('node-'+s.id,t,story.category))continue;
      emit('X-'+s.id,t,t,'产能监测',story.category===3?'urgent':'info','economy',s.code+' · '+s.firm+'动态',story.body,s.origin);
    }
  }
  return events.reverse().slice(0,90);
}

// The offline wire additionally tags both belligerents, which are explicit
// fixture inputs. No event beyond the public timeline is inspected here.
export function storyMatch(s,topic,story,scenario){
  if(!s||!topic)return '';
  if(s.id===topic.id)return '直接';
  const home=s.cc===topic.cc||s.listed===topic.cc;
  const same=s.product&&s.product===topic.product;
  const input=(a,b)=>b.product&&a.inputs?.includes('|'+b.product+'|');
  if(s.type===1){
    if(topic.type===2&&home)return '本所';
    if(topic.type===2&&s.group===topic.group)return '行业';
    if(same)return topic.type===4?'产品期货':'同品种';
    if((home||topic.type===4)&&(input(s,topic)||(s.network==='yard'&&topic.network==='haul')))return '上游';
    if(home&&(input(topic,s)||(s.network==='haul'&&topic.network==='yard')))return '下游';
  }
  if(s.type===2&&(!s.group?(home||s.code==='XSE-ALL'):topic.group===s.group))return topic.type===1?'成分股':'市场';
  if(s.type===3&&(home||s.quoteCC===topic.cc))return home?'本币':'计价币';
  if(s.type===4&&(same||input(topic,s)))return same?'生产商':'下游';
  if(story.kind==='war'&&[scenario.a,scenario.d].includes(s.cc))return '战区';
  return '';
}
