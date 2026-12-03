//+------------------------------------------------------------------+
//| LabImport.mq5 - Robot Lab cloud: builds a custom symbol from      |
//| MQL5\Files\lab_rates.bin (M1 bars) and lab_symbol.txt (specs).    |
//+------------------------------------------------------------------+
#property script_show_inputs
input string InpSymbol = "XAUUSD";
input string InpRates  = "lab_rates.bin";
input bool   InpQuit   = true;

void Log(string s){ Print(s); int h=FileOpen("lab_import.log",FILE_WRITE|FILE_READ|FILE_TXT|FILE_ANSI); if(h!=INVALID_HANDLE){ FileSeek(h,0,SEEK_END); FileWriteString(h,s+"\r\n"); FileClose(h);} }

void SI(string s,ENUM_SYMBOL_INFO_INTEGER p,long v){ ResetLastError(); if(!CustomSymbolSetInteger(s,p,v)) Log("set "+EnumToString(p)+" failed "+(string)GetLastError()); }
void SD(string s,ENUM_SYMBOL_INFO_DOUBLE p,double v){ ResetLastError(); if(!CustomSymbolSetDouble(s,p,v)) Log("set "+EnumToString(p)+" failed "+(string)GetLastError()); }
void SS(string s,ENUM_SYMBOL_INFO_STRING p,string v){ ResetLastError(); if(!CustomSymbolSetString(s,p,v)) Log("set "+EnumToString(p)+" failed "+(string)GetLastError()); }

void OnStart()
{
   Log("LabImport start, build "+(string)TerminalInfoInteger(TERMINAL_BUILD));
   string sym=InpSymbol;
   bool custom=false;
   if(SymbolExist(sym,custom))
   {
      if(!custom){ Log("symbol "+sym+" exists on the server - using a custom name"); sym=sym+".lab"; }
      else { SymbolSelect(sym,false); if(!CustomSymbolDelete(sym)) Log("delete failed "+(string)GetLastError()); }
   }
   if(!CustomSymbolCreate(sym,"RobotLab",NULL)) { Log("create failed "+(string)GetLastError()); Finish(); return; }
   // specification (overridden by lab_symbol.txt lines "KEY=VALUE")
   int digits=2; double point=0.01, contract=100, vmin=0.01, vmax=200, vstep=0.01; int spread=20, stops=0;
   double swapL=0, swapS=0, hedged=0;
   int hs=FileOpen("lab_symbol.txt",FILE_READ|FILE_TXT|FILE_ANSI);
   if(hs!=INVALID_HANDLE)
   {
      while(!FileIsEnding(hs))
      {
         string ln=FileReadString(hs); int p=StringFind(ln,"="); if(p<0) continue;
         string k=StringSubstr(ln,0,p), v=StringSubstr(ln,p+1);
         if(k=="digits") digits=(int)StringToInteger(v);
         else if(k=="point") point=StringToDouble(v);
         else if(k=="contract") contract=StringToDouble(v);
         else if(k=="volMin") vmin=StringToDouble(v);
         else if(k=="volMax") vmax=StringToDouble(v);
         else if(k=="volStep") vstep=StringToDouble(v);
         else if(k=="spread") spread=(int)StringToInteger(v);
         else if(k=="stopsLevel") stops=(int)StringToInteger(v);
         else if(k=="swapLong") swapL=StringToDouble(v);
         else if(k=="swapShort") swapS=StringToDouble(v);
         else if(k=="hedgedMargin") hedged=StringToDouble(v);
      }
      FileClose(hs);
   }
   SI(sym,SYMBOL_DIGITS,digits);
   SD(sym,SYMBOL_POINT,point);
   SD(sym,SYMBOL_TRADE_TICK_SIZE,point);
   SD(sym,SYMBOL_TRADE_CONTRACT_SIZE,contract);
   SD(sym,SYMBOL_TRADE_TICK_VALUE,point*contract);
   SD(sym,SYMBOL_TRADE_TICK_VALUE_PROFIT,point*contract);
   SD(sym,SYMBOL_TRADE_TICK_VALUE_LOSS,point*contract);
   SI(sym,SYMBOL_TRADE_CALC_MODE,SYMBOL_CALC_MODE_CFDLEVERAGE);
   SS(sym,SYMBOL_CURRENCY_BASE,"XAU");
   SS(sym,SYMBOL_CURRENCY_PROFIT,"USD");
   SS(sym,SYMBOL_CURRENCY_MARGIN,"USD");
   SD(sym,SYMBOL_VOLUME_MIN,vmin);
   SD(sym,SYMBOL_VOLUME_MAX,vmax);
   SD(sym,SYMBOL_VOLUME_STEP,vstep);
   SI(sym,SYMBOL_SPREAD_FLOAT,false);
   SI(sym,SYMBOL_SPREAD,spread);
   SI(sym,SYMBOL_TRADE_STOPS_LEVEL,stops);
   SI(sym,SYMBOL_TRADE_FREEZE_LEVEL,0);
   SI(sym,SYMBOL_TRADE_MODE,SYMBOL_TRADE_MODE_FULL);
   SI(sym,SYMBOL_TRADE_EXEMODE,SYMBOL_TRADE_EXECUTION_MARKET);
   SI(sym,SYMBOL_FILLING_MODE,SYMBOL_FILLING_FOK|SYMBOL_FILLING_IOC);
   SI(sym,SYMBOL_ORDER_MODE,127);
   SI(sym,SYMBOL_EXPIRATION_MODE,15);
   SI(sym,SYMBOL_SWAP_MODE,(swapL!=0||swapS!=0)?SYMBOL_SWAP_MODE_POINTS:SYMBOL_SWAP_MODE_DISABLED);
   SD(sym,SYMBOL_SWAP_LONG,swapL);
   SD(sym,SYMBOL_SWAP_SHORT,swapS);
   SI(sym,SYMBOL_SWAP_ROLLOVER3DAYS,WEDNESDAY);
   SD(sym,SYMBOL_MARGIN_INITIAL,0);
   SD(sym,SYMBOL_MARGIN_HEDGED,hedged*contract);
   for(int d=0; d<7; d++)
   {
      CustomSymbolSetSessionQuote(sym,(ENUM_DAY_OF_WEEK)d,0,0,86400);
      CustomSymbolSetSessionTrade(sym,(ENUM_DAY_OF_WEEK)d,0,0,86400);
   }
   // bars: int64 time, 4 x double, int64 tick volume, int32 spread  (52 bytes each)
   int hr=FileOpen(InpRates,FILE_READ|FILE_BIN);
   if(hr==INVALID_HANDLE){ Log("rates file missing "+(string)GetLastError()); Finish(); return; }
   int n=(int)(FileSize(hr)/52);
   MqlRates r[]; ArrayResize(r,n);
   for(int i=0;i<n;i++)
   {
      r[i].time=(datetime)FileReadLong(hr);
      r[i].open=FileReadDouble(hr); r[i].high=FileReadDouble(hr); r[i].low=FileReadDouble(hr); r[i].close=FileReadDouble(hr);
      r[i].tick_volume=FileReadLong(hr); r[i].spread=FileReadInteger(hr,INT_VALUE); r[i].real_volume=0;
   }
   FileClose(hr);
   ResetLastError();
   int done=CustomRatesUpdate(sym,r);
   Log(StringFormat("symbol %s: %d bars read, %d stored, first %s last %s, err %d",sym,n,done,TimeToString(r[0].time),TimeToString(r[n-1].time),GetLastError()));
   SymbolSelect(sym,true);
   int hn=FileOpen("lab_symbol_name.txt",FILE_WRITE|FILE_TXT|FILE_ANSI); if(hn!=INVALID_HANDLE){ FileWriteString(hn,sym); FileClose(hn); }
   Finish();
}
void Finish(){ Log("LabImport done"); if(InpQuit) TerminalClose(0); }
