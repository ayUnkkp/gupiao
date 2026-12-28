(function(root){
  'use strict';

  const VERSION=1;
  const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,Number.isFinite(Number(v))?Number(v):0));
  const num=(v,d=0)=>Number.isFinite(Number(v))?Number(v):d;
  const contractShares=100;

  function strikeStep(spot){
    return spot<25?.5:spot<100?1:spot<200?2.5:spot<500?5:10;
  }
  function roundStrike(value,spot,direction){
    const step=strikeStep(spot),n=value/step;
    const units=direction==='up'?Math.ceil(n):direction==='down'?Math.floor(n):Math.round(n);
    return Math.max(step,Math.round(units*step*100)/100);
  }
  function ensureState(stock){
    let state=stock.optionMarketParticipants;
    if(!state||typeof state!=='object'||Number(state.version)!==VERSION){
      state={
        version:VERSION,
        expiryDate:null,
        retailExpiryDate:null,
        institutionalExpiryDate:null,
        lastOptionDay:0,
        retailCallContracts:0,
        retailPutContracts:0,
        institutionalPutContracts:0,
        institutionalCoveredCallContracts:0,
        dealerHedgeShares:0,
        dealerGammaExposure:0,
        customerDeltaShares:0,
        lastUnderlyingPrice:Math.max(.01,num(stock.price,1)),
        lastHedgeDay:0,
        optionVolumeToday:0,
        lastOptionFlow:0,
        ivDemandPremium:0,
        putSkewPremium:0
      };
      stock.optionMarketParticipants=state;
    }
    ['retailCallContracts','retailPutContracts','institutionalPutContracts',
      'institutionalCoveredCallContracts','optionVolumeToday','ivDemandPremium','putSkewPremium'
    ].forEach(k=>state[k]=Math.max(0,num(state[k])));
    ['dealerHedgeShares','dealerGammaExposure','customerDeltaShares','lastOptionFlow']
      .forEach(k=>state[k]=num(state[k]));
    return state;
  }
  function process(stock,input,adapter){
    const o=input||{};
    const state=ensureState(stock);
    const spot=Math.max(.01,num(o.price,stock.price));
    const adv=Math.max(1000,num(o.adv,stock.avgDailyVolume||1000));
    const tickVolume=Math.max(1,num(o.tickVolume,adv/60));
    const floatShares=Math.max(1,num(stock.freeFloatShares,stock.sharesOutstanding||1));
    const retailShares=Math.max(0,num(o.retailShares,stock.retailLongShares||0));
    const institutionalShares=Math.max(0,num(o.institutionalShares,stock.institutionalLongShares||0));
    const retailFomo=clamp(o.retailFomo,0,1.5);
    const retailPanic=clamp(o.retailPanic,0,1.8);
    const macroRisk=clamp(o.macroRiskSignal,-1,1);
    const liquidityStress=clamp(o.liquidityStress,0,2.2);
    const annualVolatility=clamp(o.annualVolatility,.08,1.5);
    const valuationSignal=clamp(o.valuationSignal,-1.2,1.2);
    const institutionalTrend=clamp(o.institutionalTrendChasing,-1,1);
    const institutionalCareerRisk=clamp(o.institutionalCareerRisk,0,1.3);
    const phase=String(o.phase||'continuous');

    const expirations=adapter&&typeof adapter.expirations==='function'?adapter.expirations():[];
    if(!expirations||!expirations.length||!adapter||typeof adapter.quote!=='function'){
      return {deltaHedgeShares:0,openInterest:0,optionVolume:0,dealerGammaExposure:state.dealerGammaExposure,putCallRatio:1,ivDemandPremium:state.ivDemandPremium,putSkewPremium:state.putSkewPremium};
    }
    const retailExpiry=expirations[0];
    const institutionalExpiry=expirations[Math.min(4,expirations.length-1)];
    if(!retailExpiry||!retailExpiry.date||!institutionalExpiry||!institutionalExpiry.date){
      return {deltaHedgeShares:0,openInterest:0,optionVolume:0,dealerGammaExposure:state.dealerGammaExposure,putCallRatio:1,ivDemandPremium:state.ivDemandPremium,putSkewPremium:state.putSkewPremium};
    }
    if(state.retailExpiryDate&&state.retailExpiryDate!==retailExpiry.date){
      state.retailCallContracts*=.06;
      state.retailPutContracts*=.06;
    }
    if(state.institutionalExpiryDate&&state.institutionalExpiryDate!==institutionalExpiry.date){
      state.institutionalPutContracts*=.10;
      state.institutionalCoveredCallContracts*=.10;
    }
    state.retailExpiryDate=retailExpiry.date;
    state.institutionalExpiryDate=institutionalExpiry.date;
    state.expiryDate=retailExpiry.date;
    const day=Math.max(1,Math.floor(num(o.day,1)));
    if(state.lastOptionDay!==day){state.optionVolumeToday=0;state.lastOptionDay=day;}

    const putStrike=roundStrike(spot*.95,spot,'down');
    const callStrike=roundStrike(spot*1.04,spot,'up');
    const retailPut=adapter.quote(stock.id,'put',putStrike,retailExpiry.date);
    const retailCall=adapter.quote(stock.id,'call',callStrike,retailExpiry.date);
    const institutionalPut=adapter.quote(stock.id,'put',putStrike,institutionalExpiry.date);
    const institutionalCall=adapter.quote(stock.id,'call',callStrike,institutionalExpiry.date);
    if(!retailPut||!retailCall||!institutionalPut||!institutionalCall||
      !Number.isFinite(Number(retailPut.delta))||!Number.isFinite(Number(retailCall.delta))||
      !Number.isFinite(Number(institutionalPut.delta))||!Number.isFinite(Number(institutionalCall.delta))){
      return {deltaHedgeShares:0,openInterest:0,optionVolume:0,dealerGammaExposure:state.dealerGammaExposure,putCallRatio:1,ivDemandPremium:state.ivDemandPremium,putSkewPremium:state.putSkewPremium};
    }
    const retailPutDelta=Math.max(.12,Math.abs(num(retailPut.delta,.25)));
    const retailCallDelta=Math.max(.12,Math.abs(num(retailCall.delta,.25)));
    const institutionalPutDelta=Math.max(.12,Math.abs(num(institutionalPut.delta,.25)));
    const institutionalCallDelta=Math.max(.12,Math.abs(num(institutionalCall.delta,.25)));
    const retailPutGamma=Math.max(0,num(retailPut.gamma));
    const retailCallGamma=Math.max(0,num(retailCall.gamma));
    const institutionalPutGamma=Math.max(0,num(institutionalPut.gamma));
    const institutionalCallGamma=Math.max(0,num(institutionalCall.gamma));

    // Institutional insurance demand rises with volatility, liquidity stress and career risk.
    const riskOff=Math.max(0,-macroRisk);
    const putCoverage=clamp(
      .018+riskOff*.048+liquidityStress*.012+
      institutionalCareerRisk*.018+Math.max(0,annualVolatility-.28)*.035,
      .012,.135
    );
    // Some institutions overwrite calls to finance protection or monetize rich volatility.
    const coveredCallCoverage=clamp(
      .008+Math.max(0,-valuationSignal)*.018+
      Math.max(0,annualVolatility-.24)*.025+
      Math.max(0,institutionalPut.iv-.35)*.018,
      .006,.075
    );
    // Retail option demand is more speculative and more sensitive to FOMO / panic.
    const retailCallCoverage=clamp(.0015+retailFomo*.0105+Math.max(0,institutionalTrend)*.0015,.001,.025);
    const retailPutCoverage=clamp(.0008+retailPanic*.009+liquidityStress*.0015,.0005,.022);

    const maxCohortShares=floatShares*.18;
    const targetInstitutionalPutShares=Math.min(institutionalShares*putCoverage,maxCohortShares);
    const targetCoveredCallShares=Math.min(institutionalShares*coveredCallCoverage,maxCohortShares);
    const targetRetailCallShares=Math.min(retailShares*retailCallCoverage,maxCohortShares);
    const targetRetailPutShares=Math.min(retailShares*retailPutCoverage,maxCohortShares);
    const targets={
      institutionalPutContracts:targetInstitutionalPutShares/(institutionalPutDelta*contractShares),
      institutionalCoveredCallContracts:targetCoveredCallShares/(institutionalCallDelta*contractShares),
      retailCallContracts:targetRetailCallShares/(retailCallDelta*contractShares),
      retailPutContracts:targetRetailPutShares/(retailPutDelta*contractShares)
    };
    const speed=phase==='continuous'||phase==='regular'?.075:.035;
    const oiBefore=state.retailCallContracts+state.retailPutContracts+state.institutionalPutContracts+state.institutionalCoveredCallContracts;
    let contractsTraded=0;
    Object.keys(targets).forEach(key=>{
      const before=num(state[key]);
      const change=(targets[key]-before)*speed;
      state[key]=Math.max(0,before+change);
      contractsTraded+=Math.abs(change);
    });

    // Net customer option delta. The dealer is on the other side and hedges the opposite book delta.
    const customerDelta=
      state.retailCallContracts*retailCallDelta*contractShares-
      state.retailPutContracts*retailPutDelta*contractShares-
      state.institutionalPutContracts*institutionalPutDelta*contractShares-
      state.institutionalCoveredCallContracts*institutionalCallDelta*contractShares;
    const customerGamma=(
      state.retailCallContracts*retailCallGamma+
      state.retailPutContracts*retailPutGamma+
      state.institutionalPutContracts*institutionalPutGamma-
      state.institutionalCoveredCallContracts*institutionalCallGamma
    )*contractShares;
    state.customerDeltaShares=customerDelta;
    state.dealerGammaExposure=-customerGamma;

    // Delta hedge is incremental: spot changes alter option deltas (gamma), so the
    // market maker continually buys or sells stock rather than resetting to a fixed target.
    const hedgeTarget=customerDelta;
    const hedgeAdjustment=hedgeTarget-state.dealerHedgeShares;
    const hedgeSpeed=phase==='continuous'||phase==='regular'?.22:phase==='afterhours'?.10:.075;
    const hedgeCap=Math.min(floatShares*.000035,Math.max(tickVolume*.16,adv*.000025));
    const deltaHedgeShares=clamp(hedgeAdjustment*hedgeSpeed,-hedgeCap,hedgeCap);
    state.dealerHedgeShares+=deltaHedgeShares;
    state.lastUnderlyingPrice=spot;
    state.lastOptionFlow=contractsTraded;
    state.optionVolumeToday=Math.max(0,num(state.optionVolumeToday)+contractsTraded);

    const callOI=state.retailCallContracts;
    const putOI=state.retailPutContracts+state.institutionalPutContracts;
    const putCallRatio=callOI>0?putOI/callOI:putOI>0?4:1;
    const grossOI=callOI+putOI+state.institutionalCoveredCallContracts;
    const putPressure=clamp(Math.log1p(Math.max(0,putCallRatio-1))*.009+retailPanic*.010+riskOff*.008,0,.09);
    const broadDemand=clamp(Math.log1p(contractsTraded/Math.max(1,oiBefore+1))*.012+Math.max(0,retailFomo)*.006,0,.045);
    state.putSkewPremium=clamp(state.putSkewPremium*.92+putPressure*.08,0,.12);
    state.ivDemandPremium=clamp(state.ivDemandPremium*.94+(broadDemand+Math.max(0,retailPanic-.3)*.008)*.06,0,.08);

    return {
      deltaHedgeShares,
      openInterest:grossOI,
      callOpenInterest:callOI,
      putOpenInterest:putOI,
      optionVolume:contractsTraded,
      retailExpiryDate:retailExpiry.date,
      institutionalExpiryDate:institutionalExpiry.date,
      dealerGammaExposure:state.dealerGammaExposure,
      dealerHedgeShares:state.dealerHedgeShares,
      customerDeltaShares:customerDelta,
      putCallRatio,
      ivDemandPremium:state.ivDemandPremium,
      putSkewPremium:state.putSkewPremium,
      institutionalPutDemand:targets.institutionalPutContracts,
      retailCallDemand:targets.retailCallContracts,
      retailPutDemand:targets.retailPutContracts
    };
  }
  function selfTest(){
    const stock={id:'OPT-TEST',price:100,avgDailyVolume:1000000,freeFloatShares:10000000,sharesOutstanding:12000000,retailLongShares:400000,institutionalLongShares:800000};
    const adapter={
      expirations:()=>[{date:'2027-01-08',days:11}],
      quote:(id,type,strike)=>({delta:type==='call'?.42:-.28,gamma:.018,iv:.38,mid:2,bid:1.9,ask:2.1,openInterest:0})
    };
    const calm=process(stock,{price:100,adv:1000000,tickVolume:3000,retailShares:400000,institutionalShares:800000,retailFomo:0,retailPanic:0,macroRiskSignal:0,liquidityStress:0,annualVolatility:.22,valuationSignal:0,institutionalTrendChasing:0,institutionalCareerRisk:0,phase:'continuous'},adapter);
    const afterCalm={...stock.optionMarketParticipants};
    const stress=process(stock,{price:88,adv:1000000,tickVolume:3000,retailShares:400000,institutionalShares:800000,retailFomo:0,retailPanic:1.4,macroRiskSignal:-.8,liquidityStress:1.5,annualVolatility:.82,valuationSignal:.1,institutionalTrendChasing:-.2,institutionalCareerRisk:1,phase:'continuous'},adapter);
    return {
      ok:afterCalm.institutionalPutContracts>0&&stress.putCallRatio>calm.putCallRatio&&
        stress.deltaHedgeShares<0&&stress.putSkewPremium>afterCalm.putSkewPremium&&
        stress.openInterest>0&&Number.isFinite(stress.dealerGammaExposure),
      calm,stress
    };
  }
  root.OptionsMarketParticipants={version:VERSION,process,ensureState,selfTest};
})(typeof globalThis!=='undefined'?globalThis:this);
