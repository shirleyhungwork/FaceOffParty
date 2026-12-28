import type { Player, Room } from '../gameTypes';

type Point = { x: number; y: number };
type Phase =
  | 'topic'
  | 'drawing'
  | 'voting'
  | 'guessing'
  | 'judging'
  | 'finished';
type FAState = {
  phase: Phase; providerId: string; fakeId: string; word: string;
  order: string[]; eligible: string[]; round: number; tieBreak: boolean;
  turnIndex: number; turnId: number; turnEndsAt: number; timer?: ReturnType<typeof setTimeout>;
  strokeStarted: boolean; strokeEnded: boolean; votes: Map<string,string>; guessSubmitted: boolean;
  resolve: (rows: any[]) => void; finished: boolean;
  missed: Set<string>;
  strokes: Array<{
    playerId: string;
    turnId: number;
    points: Point[];
  }>;
};
const WORDS = ['Pineapple','Airplane','Volcano','Guitar','Penguin','Castle','Pizza','Rainbow','Bicycle','Octopus','Spaceship','Waterfall','Cactus','Dragon','Popcorn','Snowman','Telescope','Dinosaur','Hamburger','Lighthouse'];
const TURN_MS = 60_000;
type IO = { to(room: string): { emit(event: string, data?: any): unknown } };

export function createFakeArtistGame({ io, sleep, randomInt, points }: { io: IO; sleep: (ms:number)=>Promise<unknown>; randomInt:(max:number)=>number; points:number[] }) {
  const states = new WeakMap<Room, FAState>();
  const player = (room:Room,id:string) => room.players.get(id);
  const publicPlayers = (room:Room) => [...room.players.values()].map(p=>({id:p.id,name:p.name,avatar:p.avatar}));
  function emit(room:Room,event:string,data:any){io.to(room.code).emit(event,data);}
  function current(room:Room){const s=states.get(room)!;return s.order[s.turnIndex]||'';}
  function snapshot(room:Room, uid?:string){
    const s=states.get(room)!;
    return {
      phase:s.phase,
      round:s.round,
      tieBreak:s.tieBreak,
      turnId:s.turnId,
      activePlayerId:current(room),
      turnEndsAt:s.turnEndsAt,
      serverNow:Date.now(),
      players:publicPlayers(room),
      eligible:s.eligible,hasVoted:s.votes.has(uid||''),
      role:uid===s.fakeId?'fake':uid===s.providerId?'provider':'artist',
      word:uid===s.fakeId?null:s.word,providerId:s.providerId,
      strokes: s.strokes
    };
  }
  function getResumeSnapshot(room: Room, uid: string) {
    const s = states.get(room);
  
    if (!s || s.finished || !room.players.has(uid)) return null;
  
    return snapshot(room, uid);
  }
  function push(room:Room){const s=states.get(room)!;for(const p of room.players.values()) if(p.sock) io.to(p.sock).emit('fakeartist:update',snapshot(room,p.id));}
  function clearTimer(s:FAState){if(s.timer)clearTimeout(s.timer);s.timer=undefined;}
  
  function beginDrawing(room: Room, s: FAState, word: string) {
    clearTimer(s);

    s.word = word.trim();
    s.phase = 'drawing';

    emit(room, 'fakeartist:start', {
      players: publicPlayers(room),
      round: 1,
      totalRounds: 2
    });

    for (const p of room.players.values()) {
      if (!p.sock) continue;

      io.to(p.sock).emit('fakeartist:role', {
        role:
          p.id === s.fakeId
            ? 'fake'
            : p.id === s.providerId
              ? 'provider'
              : 'artist',
        word: p.id === s.fakeId ? null : s.word,
        providerId: s.providerId
      });
    }

    startTurn(room);
  }
  
	function rows(room:Room,winnerId:string,detail:string){
	  const s=states.get(room)!;
	  const all=[...room.players.keys()];

	  const order=winnerId===s.fakeId
		? [s.fakeId,...all.filter(id=>id!==s.fakeId)]
		: [...all.filter(id=>id!==s.fakeId),s.fakeId];

	  return order.map((id,i)=>{
		const p=player(room,id)!;

		return {
		  id,
		  name:p.name,
		  avatar:p.avatar,
		  score:order.length-i,
		  rank:i+1,
		  points:s.missed.has(id)
			? 1
			: points[Math.min(i,points.length-1)]||0,
		  detail:s.missed.has(id)
			? 'Disconnected · minimum points'
			: i===0
			  ? detail
			  : (id===s.fakeId?'Fake Artist':'Artist')
		};
	  });
	}

  function finish(room:Room,winnerId:string,detail:string){const s=states.get(room);if(!s||s.finished)return;s.finished=true;s.phase='finished';clearTimer(s);const result=rows(room,winnerId,detail);emit(room,'fakeartist:reveal',{fakeId:s.fakeId,providerId:s.providerId,word:s.word,winnerId,detail,players:publicPlayers(room)});s.resolve(result);states.delete(room);}
  function beginVoting(room:Room){const s=states.get(room)!;clearTimer(s);s.phase='voting';s.votes.clear();s.turnEndsAt=0;emit(room,'fakeartist:voting',{players:publicPlayers(room),eligible:s.eligible,tieBreak:s.tieBreak});push(room);}
  
	function nextDrawingTurn(room:Room){
	  const s=states.get(room)!;
	  clearTimer(s);

	  // Skip every offline player without waiting for their timer.
	  while(
		s.turnIndex<s.order.length &&
		!player(room,s.order[s.turnIndex])?.online
	  ){
		s.turnIndex++;
	  }

	  if(s.turnIndex>=s.order.length){
		if(!s.tieBreak&&s.round<2){
		  s.round++;
		  s.turnIndex=0;

		  emit(room,'fakeartist:round',{
			round:s.round,
			total:2
		  });

		  startTurn(room);
		}else{
		  beginVoting(room);
		}
		return;
	  }

	  s.turnId++;
	  s.strokeStarted=false;
	  s.strokeEnded=false;
	  s.turnEndsAt=Date.now()+TURN_MS;

	  const id=current(room);

	  emit(room,'fakeartist:turn',{
		activePlayerId:id,
		turnId:s.turnId,
		turnEndsAt:s.turnEndsAt,
		serverNow:Date.now(),
		round:s.round,
		tieBreak:s.tieBreak
	  });

	  push(room);

	  const tid=s.turnId;

	  s.timer=setTimeout(()=>{
		const live=states.get(room);

		if(
		  live===s &&
		  s.phase==='drawing' &&
		  s.turnId===tid
		){
		  emit(room,'fakeartist:turn-ended',{
			playerId:id,
			reason:'timeout'
		  });

		  s.turnIndex++;
		  nextDrawingTurn(room);
		}
	  },TURN_MS);
	}

  function startTurn(room:Room){const s=states.get(room)!;if(s.order.length===0){beginVoting(room);return;}nextDrawingTurn(room);}
  function startTieBreak(room:Room,tied:string[]) {
    const s = states.get(room)!;

    // Re-enter drawing phase after voting.
    s.phase = 'drawing';

    // Only tied players may draw.
    s.tieBreak = true;
    s.order = tied.filter(id => player(room, id)?.online);

    // All connected players can vote again afterwards.
    s.eligible = [...room.players.keys()]
      .filter(id => player(room, id)?.online);

    s.turnIndex = 0;
    s.strokeStarted = false;
    s.strokeEnded = false;

    emit(room, 'fakeartist:tie-break', {
      players: s.order.map(id => ({
        id,
        name: player(room, id)?.name,
        avatar: player(room, id)?.avatar
      }))
    });

    startTurn(room);
  }
  
  function resolveVotes(room:Room){
    const s=states.get(room);

    if(!s||s.phase!=='voting')return;

    const counts=new Map<string,number>();

    for(const vote of s.votes.values()){
      counts.set(vote,(counts.get(vote)||0)+1);
    }

    if(counts.size===0){
      finish(room,s.fakeId,'No eligible votes remain.');
      return;
    }

    const high=Math.max(...counts.values());

    const tied=[...counts]
      .filter(([,n])=>n===high)
      .map(([id])=>id);

    if(tied.length>1){
      startTieBreak(
        room,
        tied.filter(id=>player(room,id)?.online)
      );
      return;
    }

    const suspect=tied[0];

    if(suspect!==s.fakeId){
      finish(room,s.fakeId,'The group voted for the wrong player. Fake Artist wins!');
      return;
    }

    // If the actual Fake Artist is already disconnected,
    // the remaining artists win without waiting for a guess.
    if(!player(room,s.fakeId)?.online){
      finish(room,s.providerId,'Fake Artist disconnected. Artists win!');
      return;
    }

    s.phase='guessing';

    emit(room,'fakeartist:guess',{
      fakeId:s.fakeId,
      providerId:s.providerId,
      word:null
    });

    push(room);
  }

  
  function submitVote(room:Room,uid:string,target:string){
    const s=states.get(room);

    if(
      !s ||
      s.phase!=='voting' ||
      s.votes.has(uid) ||
      !s.eligible.includes(uid) ||
      !s.eligible.includes(target) ||
      !player(room,uid)?.online ||
      !player(room,target)?.online
    )return;

    s.votes.set(uid,target);

    emit(room,'fakeartist:vote-count',{
      count:s.votes.size,
      total:s.eligible.length
    });

    if(s.votes.size>=s.eligible.length){
      resolveVotes(room);
    }
  }


  function handleDisconnect(room:Room,uid:string){
    const s=states.get(room);

    if(!s||s.finished)return;

    s.missed.add(uid);

    // If the Answer Provider disconnects before choosing a word,
    // automatically use a random word and continue.
    if (s.phase === 'topic' && uid === s.providerId) {
      beginDrawing(room, s, WORDS[randomInt(WORDS.length)]);
      return;
    }

    // If the Answer Provider disconnects while judging,
    // resolve automatically so everyone is not kept waiting.
    if (s.phase === 'judging' && uid === s.providerId) {
      finish(
        room,
        s.providerId,
        'Answer Provider disconnected. Artists win!'
      );
      return;
    }

    // Remove this player from all future drawing turns.
    s.eligible=s.eligible.filter(id=>id!==uid);
    s.votes.delete(uid);

    if(s.phase==='drawing'){
      if(current(room)===uid){
        clearTimer(s);

        emit(room,'fakeartist:turn-ended',{
          playerId:uid,
          reason:'disconnected'
        });

        s.turnIndex++;
        nextDrawingTurn(room);
      }else{
        push(room);
      }

      return;
    }

    if(s.phase==='voting'){
      emit(room,'fakeartist:vote-count',{
        count:s.votes.size,
        total:s.eligible.length
      });

      if(s.votes.size>=s.eligible.length){
        resolveVotes(room);
      }else{
        push(room);
      }

      return;
    }

    if(s.phase==='guessing'&&uid===s.fakeId){
      finish(room,s.providerId,'Fake Artist disconnected. Artists win!');
      return;
    }

    push(room);
  }


  function handle(room: Room, uid: string, input: any) {
    const s = states.get(room);

    if (!s || s.finished) return;

    const reject = (reason: string) => {
      const p = player(room, uid);

      if (p?.sock) {
        io.to(p.sock).emit('fakeartist:error', {
          message: reason
        });
      }
    };

    // Host submits the secret word.
    if (input?.type === 'fakeartist:topic') {
      if (s.phase !== 'topic' || uid !== s.providerId) {
        reject('Only the host can submit the secret word.');
        return;
      }

      const word = String(input.word || '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 40);

      if (!word) {
        reject('Please enter a secret word.');
        return;
      }

      beginDrawing(room, s, word);
      return;
    }

    // Voting.
    if (input?.type === 'fakeartist:vote') {
      submitVote(room, uid, String(input.target || ''));
      return;
    }

    // Fake Artist submits a guess.
    if (
      input?.type === 'fakeartist:guess' &&
      s.phase === 'guessing' &&
      uid === s.fakeId
    ) {
      const guess = String(input.word || '')
        .trim()
        .slice(0, 60);

      if (!guess || s.guessSubmitted) return;

      s.guessSubmitted = true;
      s.phase = 'judging';

      emit(room, 'fakeartist:guess-submitted', {
        guess
      });

      const provider = player(room, s.providerId);

      if (provider?.sock) {
        io.to(provider.sock).emit('fakeartist:judge', {
          guess
        });
      }

      return;
    }

    // Host judges the Fake Artist's guess.
    if (
      input?.type === 'fakeartist:judge' &&
      s.phase === 'judging' &&
      uid === s.providerId &&
      typeof input.correct === 'boolean'
    ) {
      const correct = input.correct;

      finish(
        room,
        correct ? s.fakeId : s.providerId,
        correct
          ? 'Fake Artist guessed the word! Fake Artist wins!'
          : 'Fake Artist guessed incorrectly. Artists win!'
      );

      return;
    }

    // Drawing actions.
    if (!input?.type?.startsWith('fakeartist:stroke-')) return;

    if (s.phase !== 'drawing') {
      reject('Drawing is closed. Please wait for the next phase.');
      return;
    }

    if (uid !== current(room)) {
      reject('It is not your turn to draw yet.');
      return;
    }

    if (Number(input?.turnId) !== s.turnId) {
      reject('Your drawing turn has changed.');
      return;
    }

    if (input.type === 'fakeartist:stroke-start') {
      if (s.strokeStarted && !s.strokeEnded) {
        // The player is resuming an unfinished stroke after reconnecting.
        emit(room, 'fakeartist:stroke-start', {
          playerId: uid,
          turnId: s.turnId
        });
        return;
      }
      
      if (s.strokeStarted) {
        reject('You have already started your stroke.');
        return;
      }
      
      s.strokeStarted = true;

      s.strokes.push({
        playerId: uid,
        turnId: s.turnId,
        points: []
      });

      emit(room, 'fakeartist:stroke-start', {
        playerId: uid,
        turnId: s.turnId
      });

      return;
    }

    if (input.type === 'fakeartist:stroke-points') {
      if (!s.strokeStarted || s.strokeEnded) {
        reject('No active stroke was found.');
        return;
      }

      const pts = Array.isArray(input.points)
        ? input.points.slice(0, 160).map((p: any) => ({
            x: Math.max(0, Math.min(1, Number(p.x) || 0)),
            y: Math.max(0, Math.min(1, Number(p.y) || 0))
          }))
        : [];

      if (pts.length) {
        const stroke = [...s.strokes].reverse().find(
          item => item.turnId === s.turnId && item.playerId === uid
        );
      
        if (stroke) {
          stroke.points.push(...pts);
      
          // Keep the in-memory drawing history bounded.
          if (stroke.points.length > 5000) {
            stroke.points.splice(0, stroke.points.length - 5000);
          }
        }
      
        emit(room, 'fakeartist:stroke-points', {
          playerId: uid,
          turnId: s.turnId,
          points: pts
        });
      }

      return;
    }

    if (input.type === 'fakeartist:stroke-end') {
      if (!s.strokeStarted || s.strokeEnded) {
        reject('No active stroke was found.');
        return;
      }

      s.strokeEnded = true;
      clearTimer(s);

      emit(room, 'fakeartist:turn-ended', {
        playerId: uid,
        reason: 'drawn'
      });

      s.turnIndex++;
      nextDrawingTurn(room);
    }
  }

  async function play(room: Room): Promise<any[]> {
    const ids = [...room.players.values()]
    .filter(p => p.online)
    .map(p => p.id);

    if (ids.length < 3) {
      throw new Error('Fake Artist needs at least 3 players');
    }

    for (let n = 3; n > 0; n--) {
      emit(room, 'game:countdown', {
        game: 'fakeartist',
        n
      });
      await sleep(1000);
    }

    const providerId = room.hostId;
    const possibleFakes = ids.filter(id => id !== providerId);

    const fakeId =
      possibleFakes[randomInt(possibleFakes.length)];

    const fallbackWord = WORDS[randomInt(WORDS.length)];

    const s: FAState = {
      phase: 'topic',
      providerId,
      fakeId,
      word: '',
      order: ids.slice(),
      eligible: ids.slice(),
      round: 1,
      tieBreak: false,
      turnIndex: 0,
      turnId: 0,
      turnEndsAt: 0,
      strokeStarted: false,
      strokeEnded: false,
      votes: new Map(),
      guessSubmitted: false,
      resolve: () => {},
      finished: false,
      strokes: [],
      missed: new Set()
    };

    states.set(room, s);

    return new Promise(resolve => {
      s.resolve = resolve;

      // Create the board for everyone.
      emit(room, 'fakeartist:start', {
        players: publicPlayers(room),
        round: 1,
        totalRounds: 2
      });

      // Host gets 60 seconds to enter the actual secret word.
      const host = player(room, providerId);

      if (host?.sock) {
        io.to(host.sock).emit('fakeartist:topic', {
          endsAt: Date.now() + 60_000,
          seconds: 60
        });
      }

      // Everyone else waits.
      for (const p of room.players.values()) {
        if (p.id !== providerId && p.sock) {
          io.to(p.sock).emit('fakeartist:topic-wait', {
            providerName: host?.name || 'Host'
          });
        }
      }

      // Fallback prevents the game from getting stuck.
      s.timer = setTimeout(() => {
        if (states.get(room) !== s || s.phase !== 'topic') return;

        beginDrawing(room, s, fallbackWord);
      }, 60_000);
    });
  }

  return {
    play,
    handleInput: handle,
    handleDisconnect,
    getResumeSnapshot
  };
}
