
window.MetroPulseData = (() => {
  "use strict";

  // Bengaluru stations (approximate coordinates)
  const STATIONS = [
    {id:"STN-AP",name:"Whitefield (Kadugodi)",code:"WF",lat:12.9954,lng:77.7580,x:850,y:145,zone:2,accessible:true,evBikes:14,evDocks:20,parkingFree:112,solarPct:48,wifi:true,lockers:true},
    {id:"STN-WP",name:"Krishnarajapura (KR Puram)",code:"KR",lat:12.9977,lng:77.6952,x:760,y:185,zone:2,accessible:true,evBikes:9,evDocks:16,parkingFree:44,solarPct:35,wifi:true,lockers:false},
    {id:"STN-NG",name:"Baiyappanahalli",code:"BY",lat:12.9916,lng:77.6525,x:685,y:215,zone:2,accessible:true,evBikes:11,evDocks:18,parkingFree:86,solarPct:52,wifi:true,lockers:true},
    {id:"STN-TH",name:"Indiranagar",code:"IN",lat:12.9784,lng:77.6408,x:610,y:250,zone:1,accessible:true,evBikes:18,evDocks:24,parkingFree:28,solarPct:64,wifi:true,lockers:true},
    {id:"STN-UC",name:"Kengeri Bus Terminal",code:"KB",lat:12.9177,lng:77.4830,x:100,y:465,zone:2,accessible:true,evBikes:22,evDocks:26,parkingFree:19,solarPct:58,wifi:true,lockers:true},
    {id:"STN-OT",name:"Yeshwanthpur",code:"YP",lat:13.0285,lng:77.5407,x:255,y:110,zone:2,accessible:true,evBikes:6,evDocks:12,parkingFree:15,solarPct:20,wifi:true,lockers:false},
    {id:"STN-CS",name:"Majestic",code:"MJ",lat:12.975664,lng:77.572662,x:430,y:335,zone:1,accessible:true,evBikes:24,evDocks:32,parkingFree:64,solarPct:71,wifi:true,lockers:true},
    {id:"STN-CH",name:"MG Road",code:"MG",lat:12.975536,lng:77.606830,x:530,y:285,zone:1,accessible:true,evBikes:12,evDocks:18,parkingFree:22,solarPct:45,wifi:true,lockers:false},
    {id:"STN-HC",name:"Vijayanagar",code:"VJ",lat:12.9718,lng:77.5450,x:285,y:395,zone:2,accessible:true,evBikes:10,evDocks:16,parkingFree:53,solarPct:40,wifi:true,lockers:true},
    {id:"STN-EB",name:"Mantri Square Sampige Road",code:"MS",lat:12.990328,lng:77.570641,x:350,y:220,zone:1,accessible:true,evBikes:15,evDocks:20,parkingFree:70,solarPct:49,wifi:true,lockers:false},
    {id:"STN-SC",name:"KR Market",code:"KM",lat:12.959932,lng:77.574476,x:465,y:390,zone:1,accessible:true,evBikes:16,evDocks:24,parkingFree:140,solarPct:55,wifi:true,lockers:true},
    {id:"STN-SL",name:"Lalbagh",code:"LB",lat:12.946255,lng:77.579784,x:500,y:445,zone:1,accessible:true,evBikes:8,evDocks:14,parkingFree:38,solarPct:42,wifi:true,lockers:false},
    {id:"STN-MS",name:"Jayanagar",code:"JY",lat:12.929841,lng:77.579886,x:555,y:490,zone:2,accessible:true,evBikes:13,evDocks:18,parkingFree:31,solarPct:50,wifi:true,lockers:true},
    {id:"STN-IV",name:"Silk Institute",code:"SI",lat:12.8561,lng:77.5668,x:630,y:535,zone:2,accessible:true,evBikes:19,evDocks:24,parkingFree:92,solarPct:68,wifi:true,lockers:true}
  ];

  const SAVED_ROUTES = [
    {label:"Whitefield → Kengeri",from:"STN-AP",to:"STN-UC"},
    {label:"Yeshwanthpur → Silk Institute",from:"STN-OT",to:"STN-IV"},
    {label:"Baiyappanahalli → KR Market",from:"STN-NG",to:"STN-SC"},
    {label:"Mantri Square → Jayanagar",from:"STN-EB",to:"STN-MS"}
  ];

  const LINES = [
    {id:"M1",name:"M1 Purple Line",mode:"metro",modeLabel:"Metro",color:"#8b5cf6",headwayMin:4,baseFare:15,perStopFare:3,speed:0.055,segmentMinutes:4,stations:["STN-AP","STN-WP","STN-NG","STN-TH","STN-CH","STN-CS","STN-HC","STN-UC"]},
    {id:"M2",name:"M2 Green Line",mode:"metro",modeLabel:"Metro",color:"#22c55e",headwayMin:5,baseFare:15,perStopFare:3,speed:0.05,segmentMinutes:4,stations:["STN-OT","STN-EB","STN-CS","STN-SC","STN-SL","STN-MS","STN-IV"]},
    {id:"B1",name:"B1 City Connector",mode:"bus",modeLabel:"City Bus",color:"#f59e0b",headwayMin:8,baseFare:10,perStopFare:2,speed:0.036,segmentMinutes:7,stations:["STN-OT","STN-CS","STN-SC","STN-SL","STN-MS","STN-IV"]},
    {id:"B2",name:"B2 East-West Connector",mode:"bus",modeLabel:"City Bus",color:"#38bdf8",headwayMin:10,baseFare:10,perStopFare:2,speed:0.034,segmentMinutes:6,stations:["STN-AP","STN-WP","STN-NG","STN-TH","STN-CH","STN-CS"]}
  ];

  const INITIAL_VEHICLES = [
    {id:"M1-101",lineId:"M1",segmentIndex:1,progress:0.35,direction:1,occupancy:68,capacity:240,delayMin:0,speedKmh:62},
    {id:"M1-102",lineId:"M1",segmentIndex:4,progress:0.6,direction:-1,occupancy:54,capacity:240,delayMin:0,speedKmh:58},
    {id:"M2-201",lineId:"M2",segmentIndex:0,progress:0.5,direction:1,occupancy:74,capacity:220,delayMin:0,speedKmh:60},
    {id:"M2-202",lineId:"M2",segmentIndex:2,progress:0.25,direction:-1,occupancy:46,capacity:220,delayMin:0,speedKmh:56},
    {id:"B1-301",lineId:"B1",segmentIndex:1,progress:0.7,direction:1,occupancy:61,capacity:70,delayMin:2,speedKmh:44},
    {id:"B1-302",lineId:"B1",segmentIndex:3,progress:0.4,direction:-1,occupancy:38,capacity:70,delayMin:0,speedKmh:48},
    {id:"B2-401",lineId:"B2",segmentIndex:1,progress:0.2,direction:1,occupancy:52,capacity:65,delayMin:0,speedKmh:35},
    {id:"B2-402",lineId:"B2",segmentIndex:3,progress:0.75,direction:-1,occupancy:49,capacity:65,delayMin:0,speedKmh:38}
  ];

  const TICKET_PRODUCTS = {
    single:{label:"Single Journey Ticket",basePrice:15,validityHours:2,unlimited:false},
    day_pass:{label:"24-Hour Unlimited Day Pass",basePrice:60,validityHours:24,unlimited:true},
    week_pass:{label:"7-Day Commuter Pass",basePrice:250,validityHours:168,unlimited:true},
    student_month:{label:"Student Monthly Smart Pass",basePrice:900,validityHours:720,unlimited:true}
  };

  const TIER_DISCOUNTS = {
    regular:{label:"Regular Adult",multiplier:1},
    student:{label:"Student (-40%)",multiplier:0.6},
    senior:{label:"Senior / Access (-50%)",multiplier:0.5}
  };

  const ANALYTICS_DATASETS = {
    today:{
      ridership:"48,920",ridershipDelta:"+6.4% vs last week",co2:"18.4 t",co2Note:"Estimated daily environmental impact",
      hourly:[1850,3620,5480,6120,3940,3180,3450,3290,3010,3560,4680,5910,5640,3890,2410,1590].map((riders,i)=>({hour:`${String(i+6).padStart(2,"0")}h`,riders}))
    },
    weekday:{
      ridership:"52,340",ridershipDelta:"30-day weekday average",co2:"19.8 t",co2Note:"Estimated daily environmental impact",
      hourly:[2100,4120,6150,6480,4020,3340,3610,3420,3190,3780,5120,6340,5890,4050,2560,1710].map((riders,i)=>({hour:`${String(i+6).padStart(2,"0")}h`,riders}))
    },
    weekend:{
      ridership:"31,480",ridershipDelta:"Leisure & shopping peaks",co2:"11.9 t",co2Note:"Estimated daily environmental impact",
      hourly:[680,1040,1580,2320,3140,3820,4290,4410,4180,3960,3890,3640,3250,2740,2120,1490].map((riders,i)=>({hour:`${String(i+6).padStart(2,"0")}h`,riders}))
    }
  };

  const INITIAL_ALERTS = [
    {id:"ALT-101",lineId:"B1",severity:"medium",title:"Traffic Delay on B1 City Connector",detail:"B1-301 is running approximately 2 minutes behind its simulated schedule near Majestic due to demonstration peak-hour traffic.",timestamp:"Just now"},
    {id:"ALT-102",lineId:"M1",severity:"info",title:"Metro Energy Monitoring Active",detail:"Demonstration energy monitoring is active at Majestic.",timestamp:"12m ago"}
  ];

  const stationMap = new Map(STATIONS.map(s=>[s.id,s]));
  const lineMap = new Map(LINES.map(l=>[l.id,l]));

  const state = {
    vehicles:INITIAL_VEHICLES.map(v=>({...v})),
    alerts:INITIAL_ALERTS.map(a=>({...a})),
    selectedStationId:"STN-CS",
    selectedVehicleId:null,
    activeModeFilter:"all",
    simPaused:false,
    simSpeed:1
  };

  function getStation(id) {
    return stationMap.get(id)||null;
  }

  function getLine(id) {
    return lineMap.get(id)||null;
  }

  function getLinesAtStation(stationId) {
    if(!getStation(stationId)) return [];
    return LINES.filter(line=>line.stations.includes(stationId));
  }

  function getStationCoordinates(stationId) {
    const station=getStation(stationId);
    if(!station) return null;
    const lat=Number(station.lat),lng=Number(station.lng);
    if(!Number.isFinite(lat)||!Number.isFinite(lng)||lat < -90||lat > 90||lng < -180||lng > 180) return null;
    return {lat,lng};
  }

  function getStationsForLine(lineId) {
    const line=getLine(lineId);
    return line?line.stations.map(getStation).filter(Boolean):[];
  }

  function getVehicle(vehicleId) {
    return state.vehicles.find(v=>v.id===vehicleId)||null;
  }

  function validateData() {
    const errors=[];
    const warnings=[];
    const stationIds=new Set();
    const lineIds=new Set();
    const vehicleIds=new Set();

    STATIONS.forEach(s=>{
      if(stationIds.has(s.id)) errors.push(`Duplicate station ID: ${s.id}`);
      stationIds.add(s.id);
      if(!getStationCoordinates(s.id)) errors.push(`Invalid coordinates: ${s.id}`);
    });

    LINES.forEach(line=>{
      if(lineIds.has(line.id)) errors.push(`Duplicate line ID: ${line.id}`);
      lineIds.add(line.id);
      if(!["bus","metro"].includes(line.mode)) errors.push(`Invalid transport mode: ${line.id}`);
      if(line.stations.length<2) errors.push(`Insufficient stations: ${line.id}`);
      line.stations.forEach(id=>{
        if(!stationMap.has(id)) errors.push(`Unknown station ${id} in ${line.id}`);
      });
    });

    SAVED_ROUTES.forEach(route=>{
      if(!stationMap.has(route.from)||!stationMap.has(route.to)) errors.push(`Invalid saved route: ${route.label}`);
    });

    INITIAL_VEHICLES.forEach(vehicle=>{
      if(vehicleIds.has(vehicle.id)) errors.push(`Duplicate vehicle ID: ${vehicle.id}`);
      vehicleIds.add(vehicle.id);
      const line=lineMap.get(vehicle.lineId);
      if(!line) errors.push(`Unknown vehicle line: ${vehicle.id}`);
      else if(!Number.isInteger(vehicle.segmentIndex)||vehicle.segmentIndex<0||vehicle.segmentIndex>=line.stations.length-1) errors.push(`Invalid vehicle segment: ${vehicle.id}`);
      if(vehicle.progress<0||vehicle.progress>1) errors.push(`Invalid vehicle progress: ${vehicle.id}`);
      if(vehicle.occupancy<0||vehicle.occupancy>vehicle.capacity) warnings.push(`Check occupancy: ${vehicle.id}`);
    });

    return {valid:errors.length===0,errors,warnings};
  }

  const validation=validateData();
  if(!validation.valid) console.error("MetroPulse data validation failed:",validation.errors);
  if(validation.warnings.length) console.warn("MetroPulse data warnings:",validation.warnings);

  return {
    STATIONS,LINES,SAVED_ROUTES,INITIAL_VEHICLES,TICKET_PRODUCTS,
    TIER_DISCOUNTS,ANALYTICS_DATASETS,INITIAL_ALERTS,state,
    getStation,getLine,getLinesAtStation,getStationCoordinates,
    getStationsForLine,getVehicle,validateData
  };
})();
