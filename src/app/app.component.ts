import { Component } from '@angular/core';
import { io ,Socket} from 'socket.io-client';

@Component({
  selector: 'app-root',
  templateUrl: './app.component.html',
  styleUrls: ['./app.component.scss']
})
export class AppComponent {
  title = 'webrtc';
  socket!: Socket;
  localStream!: MediaStream;
  peerConnections: { [id: string]: RTCPeerConnection } = {};
  remoteStreams: { id: string; stream: MediaStream }[] = [];
   Yours_id=[]
   isVideoOn = true;

  roomId = 'test-room';

  async ngOnInit() {
    this.socket = io('http://localhost:4000');
    this.localStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });

    const localVideo = document.getElementById('localVideo') as HTMLVideoElement;
    localVideo.srcObject = this.localStream;

    this.socket.emit('join', this.roomId);

    this.socket.on('user-joined', async (userId: string) => {
      await this.createConnection(userId, true);
      console.log(userId, "userId")
    });

    this.socket.on('signal', async ({ from, signal }) => {
      if (!this.peerConnections[from]) {
        await this.createConnection(from, false);
      }
    
      const pc = this.peerConnections[from];
    
      if (signal.sdp) {
        await pc.setRemoteDescription(new RTCSessionDescription(signal));
        if (signal.type === 'offer') {
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          this.socket.emit('signal', { to: from, from: this.socket.id, signal: answer });
        }
      } else if (signal.candidate) {
        await pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
      }
    });

    this.socket.on('user-left', (userId: string) => {
      const videoElement = document.getElementById(userId);
      if (videoElement) videoElement.remove();
      delete this.peerConnections[userId];
    });
  }

  async createConnection(userId: string, isInitiator: boolean) {
    const pc = new RTCPeerConnection();
    this.peerConnections[userId] = pc;
  
    this.localStream.getTracks().forEach(track => {
      pc.addTrack(track, this.localStream);
    });
  
    // Handle remote stream
    pc.ontrack = (event) => {
      let existing = this.remoteStreams.find(r => r.id === userId);
      if (!existing) {
        const remoteStream = event.streams[0];
        this.remoteStreams.push({ id: userId, stream: remoteStream });
        console.log(this.remoteStreams, "remoteStreams")
        setTimeout(() => {
          const videoElement = document.getElementById(userId) as HTMLVideoElement;
          if (videoElement && !videoElement.srcObject) {
            videoElement.srcObject = remoteStream;
          }
        }, 200);
      }
    };
  
    // ICE candidates (optional if both in local network)
    pc.onicecandidate = (event) => {
      if (event.candidate) {
        this.socket.emit('signal', {
          to: userId,
          from: this.socket.id,
          signal: { candidate: event.candidate }
        });
      }
    };
  
    if (isInitiator) {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      this.socket.emit('signal', { to: userId, from: this.socket.id, signal: offer });
    }
  }

  leftMeeting() {
    // 1. Close all peer connections
    for (const id in this.peerConnections) {
      this.peerConnections[id].close();
      delete this.peerConnections[id];
    }
  
    // 2. Stop all tracks of the local stream
    if (this.localStream) {
      this.localStream.getTracks().forEach(track => track.stop());
    }
  
    // 3. Clear remote streams
    this.remoteStreams = [];
  
    // 4. Disconnect from socket
    if (this.socket) {
      this.socket.disconnect();
    }
  
    // 5. Optionally: Clear local video
    const localVideo = document.getElementById('localVideo') as HTMLVideoElement;
    if (localVideo) {
      console.log(localVideo, "localVideo")
      localVideo.srcObject = null;
    }
  
    alert('You have left the meeting.');
  }
  


  async toggleVideo() {
    if (!this.localStream) return;
  
    const videoTrack = this.localStream.getVideoTracks()[0];
    if (!videoTrack) return;
  
    // Toggle state
    this.isVideoOn = !this.isVideoOn;
    videoTrack.enabled = this.isVideoOn;
  
    // Ensure SAME track is attached to all peers
    for (const userId in this.peerConnections) {
      const pc = this.peerConnections[userId];
      const sender = pc.getSenders().find(
        s => s.track && s.track.kind === 'video'
      );
  
      if (sender) {
        await sender.replaceTrack(videoTrack);
      }
    }
  
    console.log(
      this.isVideoOn
        ? "📹 Video ON (track resumed)"
        : "📷 Video OFF (track muted)"
    );
  }

  ngOnDestroy(): void {
    this.socket.disconnect();
  }
}
