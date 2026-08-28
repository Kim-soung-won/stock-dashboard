import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { AccountModule } from './account/account.module';
import { AuthModule } from './auth/auth.module';
import { CompetitionModule } from './competition/competition.module';
import { HealthController } from './common/health.controller';
import { KiwoomModule } from './kiwoom/kiwoom.module';
import { MarketModule } from './market/market.module';
import { PrismaModule } from './prisma/prisma.module';
import { RealtimeModule } from './realtime/realtime.module';
import { TradingModule } from './trading/trading.module';
import { WatchlistModule } from './watchlist/watchlist.module';
import { ProfileModule } from './profile/profile.module';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    KiwoomModule,
    PrismaModule,
    MarketModule,
    AccountModule,
    TradingModule,
    RealtimeModule,
    AuthModule,
    CompetitionModule,
    WatchlistModule,
    ProfileModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
